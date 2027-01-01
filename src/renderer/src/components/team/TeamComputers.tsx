// The bots, on the computer where they live: what each runs on, and how many of its workers are busy.
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, Lock } from 'lucide-react'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { BotAgentLaunchPicker } from '@/components/bots/chats/BotAgentLaunchPicker'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { BotGroupFaces } from '@/components/bots/groups/BotGroupFaces'
import { useConfirmBotHomeAgentSwitch } from '@/components/bots/home-chat/bot-home-agent-switch-confirm'
import {
  openBotFromSidebar,
  openBotGroupFromSidebar
} from '@/components/bots/sidebar/rows/open-bot-row'
import { useBotAgentMenu } from '@/components/bots/settings-view/use-bot-agent-choices'
import { botErrorText } from '@/components/bots/core/bot-presentation'
import { useFinishedWorkerTime } from '@/components/bots/work/finished-worker-time'
import { useBotCareDial } from '@/components/care-dial/use-bot-care-dial'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { updateBot } from '@/lib/bot-catalog'
import { botHostTarget, botRefKey } from '@/lib/bot-hosts'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { botGroupFaces } from '#shared/bots/groups/bot-group-face-layout'
import { botGroupMemberBots } from '#shared/bots/groups/bot-group-roster'

import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { isSameStart, startOfLaunch, type TeamStart } from './team-start'
import { startWords } from './team-words'
import type { TeamHost } from './use-team-computers'
import { TeamCard, TeamRow, TeamSection } from './TeamParts'
import { useModelLists } from './use-model-words'
import { startHere } from './use-team-settings'
import type { ServerTeams } from './use-server-teams'

/** So many rows show; the rest waits behind one line that says how many there are. */
const SHOWN = 6
const nothing = (): void => {}

export type TeamComputerView = {
  id: string
  label: string
  hosts: readonly TeamHost[]
  state: 'on' | 'connecting' | 'off' | 'needs-update'
  heardAt: number | undefined
}

export function TeamComputer({
  computer,
  start,
  teams,
  busy,
  differs,
  onUseSame
}: {
  computer: TeamComputerView
  start: TeamStart
  teams: ServerTeams
  /** How many workers are at work, by bot or group. */
  busy: ReadonlyMap<string, number>
  /** It has choices of its own for new chats or for who does what. */
  differs: boolean
  onUseSame: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [all, setAll] = useState(false)
  const since = useFinishedWorkerTime(computer.state === 'off' ? computer.heardAt : undefined)
  const count = computer.hosts.reduce((sum, host) => sum + host.bots.length + host.groups.length, 0)
  const hiddenCount = all || count <= SHOWN + 1 ? 0 : count - SHOWN
  const note = {
    on: null,
    connecting: t('runtime.health.connecting', 'Connecting'),
    off: since
      ? t('resourceManager.computers.offSince', 'Off since {{time}}', { time: since })
      : t('resourceManager.computers.off', 'Off'),
    'needs-update': t('auto.components.settings.serverList.needsUpdate', 'Needs update')
  }[computer.state]
  let room = count - hiddenCount
  const parts = computer.hosts.map((host) => {
    const bots = host.bots.slice(0, room)
    room -= bots.length
    const groups = host.groups.slice(0, room)
    room -= groups.length
    return { ...host, bots, groups }
  })
  const hiddenBusy = computer.hosts
    .flatMap(({ bots, groups }) => [...bots, ...groups])
    .filter((each) => !parts.some(({ bots, groups }) => [...bots, ...groups].includes(each)))
    .reduce((sum, each) => sum + (busy.get(botRefKey(each)) ?? 0), 0)
  return (
    <TeamSection
      title={computer.label}
      note={
        note ?? (differs ? t('team.computer.differs', 'New chats start differently here') : null)
      }
      action={
        differs && computer.state === 'on' ? (
          <Button type="button" variant="link" size="inlineText" onClick={onUseSame}>
            {t('team.computer.useSame', 'Use the same as above')}
          </Button>
        ) : null
      }
    >
      <TeamCard>
        {parts.map((host) => (
          <HostRows
            key={host.hostId}
            host={host}
            label={computer.label}
            isOn={computer.state === 'on'}
            start={start}
            team={host.environmentId === null ? undefined : teams[host.environmentId]}
            busy={busy}
          />
        ))}
        {count > SHOWN + 1 ? (
          <button
            type="button"
            aria-expanded={all}
            className="flex min-h-9 w-full items-center gap-2 px-3.5 text-left text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={() => setAll(!all)}
          >
            <span className="min-w-0 flex-1 truncate">
              {all
                ? t('team.computer.fewer', 'Show fewer')
                : t('team.computer.more', '{{count}} more', { count: hiddenCount })}
            </span>
            {hiddenBusy > 0 ? <Busy count={hiddenBusy} /> : null}
            <ChevronDown aria-hidden className={all ? 'size-3.5 rotate-180' : 'size-3.5'} />
          </button>
        ) : null}
      </TeamCard>
    </TeamSection>
  )
}

function Busy({ count }: { count: number }): React.JSX.Element {
  const t = useTranslate()
  return (
    <span className="inline-flex items-center gap-1.5">
      <AgentWorkingSpinner size={10} />
      {t('bots.row.workersBusy', '{{count}} workers busy', {
        count,
        defaultValue_one: '{{count}} worker busy'
      })}
    </span>
  )
}

/** The rows of one server; a computer can have two. */
function HostRows({
  host,
  label,
  isOn,
  start,
  team,
  busy
}: {
  host: TeamHost
  label: string
  isOn: boolean
  start: TeamStart
  team: ServerTeams[string] | undefined
  busy: ReadonlyMap<string, number>
}): React.JSX.Element {
  const settings = useAppStoreKey('settings')
  const menu = useBotAgentMenu(host.hostId, isOn, host.bots[0]?.agent)
  const startsOf = (bot: Bot): TeamStart | null =>
    bot.launch?.model
      ? startOfLaunch(bot.agent, bot.launch)
      : host.environmentId === null
        ? startHere(settings, bot.agent)
        : (team?.starts[bot.agent] ?? null)
  const lists = useModelLists(
    botHostTarget(host.hostId),
    [...host.bots.map(startsOf), host.environmentId === null ? start : null],
    isOn
  )
  return (
    <>
      {host.bots.map((bot) => (
        <BotRow
          key={botRefKey(bot)}
          bot={bot}
          computer={label}
          isOn={isOn}
          start={start}
          inherited={bot.launch?.model ? startOf(bot.agent) : startsOf(bot)}
          lists={lists}
          menu={menu}
          busy={busy.get(botRefKey(bot)) ?? 0}
        />
      ))}
      {host.groups.map((group) => (
        <GroupRow
          key={botRefKey(group)}
          group={group}
          bots={host.bots}
          isOn={isOn}
          busy={busy.get(botRefKey(group)) ?? 0}
        />
      ))}
    </>
  )

  function startOf(agent: string): TeamStart | null {
    return host.environmentId === null ? startHere(settings, agent) : (team?.starts[agent] ?? null)
  }
}

function BotRow({
  bot,
  computer,
  isOn,
  start,
  inherited,
  lists,
  menu,
  busy
}: {
  bot: Bot
  computer: string
  isOn: boolean
  start: TeamStart
  /** What it runs without a model of its own; null while its computer has not said. */
  inherited: TeamStart | null
  lists: ReturnType<typeof useModelLists>
  menu: ReturnType<typeof useBotAgentMenu>
  busy: number
}): React.JSX.Element {
  const t = useTranslate()
  const confirmAgentSwitch = useConfirmBotHomeAgentSwitch()
  const update = async (updates: Parameters<typeof updateBot>[1]): Promise<Bot | null> => {
    try {
      return await updateBot(bot, updates)
    } catch (error) {
      toast.error(botErrorText(error))
      return null
    }
  }
  const care = useBotCareDial(bot, (launch) => update({ launch }))
  const follows = !bot.launch
  const isSame = isSameStart(inherited, start)
  const own = startWords(startOfLaunch(bot.agent, bot.launch), lists)
  const there = inherited && startWords(inherited, lists)
  const change = async (
    agent: Bot['agent'],
    launch: Bot['launch'] | undefined,
    modelLabel?: string
  ): Promise<void> => {
    if (agent === bot.agent) {
      if (JSON.stringify(launch) !== JSON.stringify(bot.launch)) {
        await update({ launch: launch ?? null })
      }
    } else if (await confirmAgentSwitch(bot.name, agent, modelLabel)) {
      await update({ agent, launch: launch ?? null })
    }
  }
  const detail = there ? [there.label, there.detail].filter(Boolean).join(' · ') : undefined
  return (
    <TeamRow
      dimmed={!isOn || bot.paused === true}
      picture={<BotAvatar bot={bot} className="size-6" />}
      control={
        <BotAgentLaunchPicker
          model={menu.model}
          choices={menu.choices}
          hostId={bot.hostId}
          worktreeId={folderWorkspaceKey(bot.folderWorkspaceId)}
          value={{ agent: bot.agent, launch: bot.launch, permissionMode: bot.permissionMode }}
          trigger={
            care?.stepName
              ? { label: care.stepName, detail: own.label }
              : { label: own.label, detail: own.detail }
          }
          care={care}
          inherit={{
            label: isSame
              ? t('team.bot.same', 'Same as above')
              : t('team.bot.default', 'As new chats on {{computer}}', { computer }),
            detail,
            agent: bot.agent,
            chosen: follows,
            onChoose: () => void change(bot.agent, undefined)
          }}
          disabled={!isOn}
          withPermission={false}
          showChatDefaultHint={false}
          variant="switcher"
          browseOnTab
          onChange={(setup, _permissionPicked, modelLabel) =>
            void change(setup.agent, setup.launch, modelLabel)
          }
        />
      }
    >
      <OpenButton name={bot.name} onOpen={() => openBotFromSidebar(bot, nothing)} />
      <UnderName busy={busy} words={bot.paused ? t('bots.row.paused', 'Paused') : null} />
    </TeamRow>
  )
}

function GroupRow({
  group,
  bots,
  isOn,
  busy
}: {
  group: BotGroup
  bots: readonly Bot[]
  isOn: boolean
  busy: number
}): React.JSX.Element {
  const t = useTranslate()
  const members = useMemo(() => botGroupMemberBots(group, bots), [group, bots])
  return (
    <TeamRow
      dimmed={!isOn}
      picture={
        <BotGroupFaces faces={botGroupFaces(members, botRefKey)} className="size-6" slot={24} />
      }
      control={
        <p className="px-3 text-[13px] text-muted-foreground">
          {t('team.group.own', 'Each bot on its own model')}
        </p>
      }
    >
      <OpenButton name={group.name} onOpen={() => openBotGroupFromSidebar(group, nothing)} />
      <UnderName
        busy={busy}
        words={t('team.group.bots', 'Group of {{count}} bots', {
          count: members.length,
          defaultValue_one: 'Group of {{count}} bot'
        })}
      />
    </TeamRow>
  )
}

const OpenButton = ({ name, onOpen }: { name: string; onOpen: () => void }): React.JSX.Element => (
  <button
    type="button"
    className="block max-w-full truncate rounded-sm text-left text-[13px] font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    onClick={onOpen}
  >
    {name}
  </button>
)

function UnderName({
  busy,
  words
}: {
  busy: number
  words: string | null
}): React.JSX.Element | null {
  return busy > 0 || words ? (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {words}
      {busy > 0 ? <Busy count={busy} /> : null}
    </div>
  ) : null
}

/** What a computer cannot do yet, named once, so nobody looks for it in the rows. */
export function NeedsNewer({ names }: { names: readonly string[] }): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  return names.length === 0 ? null : (
    <p className="flex items-start gap-2 px-3.5 pt-2 text-xs text-muted-foreground">
      <Lock aria-hidden className="mt-0.5 size-3 shrink-0" />
      <span>
        {t(
          'team.needsNewer',
          'Workers, small jobs and a second look: needs a newer version on {{names}}',
          {
            names: new Intl.ListFormat(locale).format(names)
          }
        )}
      </span>
    </p>
  )
}
