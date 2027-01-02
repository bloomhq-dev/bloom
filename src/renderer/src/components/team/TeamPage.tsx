// Team: who works where, on which model. Opening it changes nothing; only a pick does.
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown } from 'lucide-react'
import { useBotAgentMenu } from '@/components/bots/settings-view/use-bot-agent-choices'
import { RailPage, RailPageBody, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { CollapsePresence } from '@/components/ui/collapse'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { CareStep } from '#shared/care-dial/care-dial'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import type { TeamRoles as Roles } from '#shared/team/team-roles'
import { NeedsNewer, TeamComputer } from './TeamComputers'
import { TeamContext } from './TeamContext'
import { TeamMoreForWorkers } from './TeamMoreForWorkers'
import { TeamRoles } from './TeamRoles'
import { TeamRoomLeft } from './TeamRoomLeft'
import type { TeamStart } from './team-start'
import { serverFollows, useServerTeams, type TeamServer } from './use-server-teams'
import { useTeamComputers } from './use-team-computers'
import { useTeamSettings } from './use-team-settings'

export default function TeamPage(): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const menu = useBotAgentMenu(LOCAL_EXECUTION_HOST_ID, true)
  const { start, step, roles, setStart, setRoles } = useTeamSettings(menu.defaultAgent)
  const { bots, computers, busy } = useTeamComputers()
  const servers: TeamServer[] = computers.flatMap(({ hosts, label, state }) =>
    state === 'on'
      ? hosts.flatMap(({ environmentId, bots: there }) =>
          environmentId === null ? [] : [{ environmentId, label, bots: there }]
        )
      : []
  )
  const { teams, writeStart, writeRoles } = useServerTeams(servers)
  const follows = new Map(
    servers.flatMap(({ environmentId }) => {
      const team = teams[environmentId]
      return team ? [[environmentId, serverFollows(team, start, roles)] as const] : []
    })
  )
  const names = (list: readonly TeamServer[]): string =>
    new Intl.ListFormat(locale).format([...new Set(list.map(({ label }) => label))])

  /** Writes to each of these servers, and names the ones that did not take it. */
  const tell = async (
    those: readonly TeamServer[],
    write: (environmentId: string) => Promise<void>
  ): Promise<void> => {
    const results = await Promise.allSettled(those.map(({ environmentId }) => write(environmentId)))
    const missed = those.filter((_server, index) => results[index]?.status === 'rejected')
    if (missed.length > 0) {
      toast.error(
        t('team.serverMissed', 'Not changed on {{names}}. Try again there.', {
          names: names(missed)
        })
      )
    }
  }
  const changeStart = async (next: TeamStart, nextStep: CareStep | null): Promise<void> => {
    const same = servers.filter(
      ({ environmentId }) =>
        follows.get(environmentId)?.start === true && teams[environmentId]?.takesStart === true
    )
    if (await setStart(next, nextStep)) {
      await tell(same, (id) => writeStart(id, next, nextStep))
    }
  }
  const changeRoles = async (next: Roles): Promise<void> => {
    const same = servers.filter(({ environmentId }) => follows.get(environmentId)?.roles === true)
    if (await setRoles(next)) {
      await tell(same, (id) => writeRoles(id, next))
    }
  }
  const shareWith = (those: readonly TeamServer[]): void => {
    if (start === null) {
      return
    }
    void tell(those, async (id) => {
      if (follows.get(id)?.start === false) {
        await writeStart(id, start, step)
      }
      if (follows.get(id)?.roles === false && teams[id]?.roles) {
        await writeRoles(id, roles)
      }
    })
  }
  const together = servers.filter(({ environmentId }) => follows.get(environmentId)?.start === true)
  const older = servers.filter(({ environmentId }) => teams[environmentId]?.roles === null)
  const withoutContext = servers.filter(({ environmentId }) => {
    const team = teams[environmentId]
    return team !== undefined && team.roles !== null && !team.takesContext
  })

  return (
    <RailPage>
      <RailPageHeader
        title={t('team.title', 'Team')}
        headingProps={{ tabIndex: -1, 'data-rail-page-focus-target': '' }}
        meta={
          bots.length === 0
            ? null
            : computers.length === 1
              ? t('team.count', '{{count}} bots', {
                  count: bots.length,
                  defaultValue_one: '{{count}} bot'
                })
              : t('team.countOn', '{{bots}} bots on {{computers}} computers', {
                  bots: bots.length,
                  computers: computers.length
                })
        }
      />
      <RailPageBody>
        <RailPageScroll
          containerGutter
          className="relative flex-1 overflow-y-auto px-(--rail-page-gutter) pb-6 scrollbar-sleek"
        >
          <div className="mx-auto max-w-4xl">
            {start ? (
              <>
                <TeamRoles
                  menu={menu}
                  start={start}
                  step={step}
                  roles={roles}
                  note={
                    together.length > 0
                      ? t('team.alsoOn', 'Here and on {{names}}', { names: names(together) })
                      : null
                  }
                  onStart={(next, nextStep) => void changeStart(next, nextStep)}
                  onRoles={(next) => void changeRoles(next)}
                />
                <TeamContext
                  start={start}
                  roles={roles}
                  bots={bots}
                  onRoles={(next) => void changeRoles(next)}
                />
                <NeedsNewer names={older.map(({ label }) => label)} />
                <NeedsNewer names={withoutContext.map(({ label }) => label)} onlyContext />
                {computers.map((computer) => {
                  const own = servers.filter(
                    ({ environmentId }) =>
                      computer.hosts.some((host) => host.environmentId === environmentId) &&
                      differs(follows.get(environmentId), teams[environmentId], start)
                  )
                  return (
                    <TeamComputer
                      key={computer.id}
                      computer={computer}
                      start={start}
                      teams={teams}
                      busy={busy}
                      differs={own.length > 0}
                      onUseSame={() => shareWith(own)}
                    />
                  )
                })}
              </>
            ) : null}
            <TeamRoomLeft />
            <MoreForWorkers />
          </div>
        </RailPageScroll>
      </RailPageBody>
    </RailPage>
  )
}

/** Only what its version lets the person change from here counts as a difference to take away. */
function differs(
  follows: { start: boolean; roles: boolean } | undefined,
  team: ReturnType<typeof useServerTeams>['teams'][string] | undefined,
  start: TeamStart
): boolean {
  return (
    follows !== undefined &&
    team !== undefined &&
    ((!follows.start && team.takesStart && team.starts[start.agent] !== undefined) ||
      (!follows.roles && team.roles !== null))
  )
}

function MoreForWorkers(): React.JSX.Element {
  const t = useTranslate()
  const at = useAppStoreKey('teamPageAt')
  const [open, setOpen] = useState(at === 'workers')
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (at === 'workers') {
      setOpen(true)
      button.current?.scrollIntoView({ block: 'start' })
      button.current?.focus({ preventScroll: true })
      useAppStore.setState({ teamPageAt: null })
    }
  }, [at])
  return (
    <section className="pt-4.5">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        className="flex min-h-7 w-full items-center gap-1.5 rounded-md text-left text-[13px] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen(!open)}
      >
        {t('team.more.title', 'More for workers')}
        <ChevronDown
          aria-hidden
          className={cn(
            'size-3 transition-transform duration-[260ms] ease-out motion-reduce:transition-none',
            !open && '-rotate-90'
          )}
        />
      </button>
      <CollapsePresence value={open ? open : null}>{() => <TeamMoreForWorkers />}</CollapsePresence>
    </section>
  )
}
