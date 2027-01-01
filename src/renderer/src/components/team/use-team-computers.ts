// The bots and groups of the person, each under the computer where it lives, and each computer once.
import { useMemo, useSyncExternalStore } from 'react'
import { useBotHomeWorkers } from '@/components/bots/sidebar/ordering/use-bot-sidebar-arrangement'
import {
  readSamePairs,
  subscribeToSamePairs
} from '@/components/status-bar/resources/computers/same-computer'
import { useComputers } from '@/components/status-bar/resources/computers/use-computers'
import { useBotHomeWorkspaces, useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { botRefKey, botTarget } from '@/lib/bot-hosts'
import { useLiveBotHostIds } from '@/lib/bot-host-views'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { isSharedBotHost } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { countLiveBotWorkspaces } from '#shared/bots/sidebar/bot-sidebar-workspaces'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { getRepoExecutionHostId } from '#shared/execution-host/execution-host'
import type { TeamComputerView } from './TeamComputers'

export type TeamHost = {
  hostId: ExecutionHostId
  /** Null for this computer itself. */
  environmentId: string | null
  bots: readonly Bot[]
  groups: readonly BotGroup[]
}

const NO_FOLLOWED = { hostId: null, label: null }

export function useTeamComputers(): {
  bots: readonly Bot[]
  computers: readonly TeamComputerView[]
  busy: ReadonlyMap<string, number>
} {
  const t = useTranslate()
  const listedBots = useBots()
  const listedGroups = useBotGroups()
  const bots = useMemo(
    () => listedBots.filter(({ hostId }) => !isSharedBotHost(hostId)),
    [listedBots]
  )
  const groups = useMemo(
    () => listedGroups.filter(({ hostId }) => !isSharedBotHost(hostId)),
    [listedGroups]
  )
  const pairs = useSyncExternalStore(subscribeToSamePairs, readSamePairs)
  const known = useComputers(NO_FOLLOWED, pairs)
  const live = useLiveBotHostIds(true)
  const hostIds = useMemo(
    (): ExecutionHostId[] => [...new Set([...bots, ...groups].map(({ hostId }) => hostId))],
    [bots, groups]
  )
  const names = useAppStoreFields(
    EXECUTION_HOST_LABEL_FIELDS,
    useShallow((state) =>
      hostIds.map((hostId) => selectExecutionHostDisplayLabel(state, hostId, { t }))
    )
  )
  const computers = useMemo((): TeamComputerView[] => {
    const hostOf = (hostId: ExecutionHostId): TeamHost => {
      const target = botTarget({ hostId })
      return {
        hostId,
        environmentId: target.kind === 'environment' ? target.environmentId : null,
        bots: bots.filter((bot) => bot.hostId === hostId),
        groups: groups.filter((group) => group.hostId === hostId)
      }
    }
    const listed = known.flatMap((computer): TeamComputerView[] => {
      const servers = computer.servers.filter(({ hostId }) => hostIds.includes(hostId))
      if (servers.length === 0) {
        return []
      }
      const best = servers.find(({ contact }) => contact === 'on') ?? servers[0]!
      return [
        {
          id: computer.id,
          label: computer.label,
          hosts: servers.map(({ hostId }) => hostOf(hostId)),
          state: best.contact,
          heardAt: best.heardAt
        }
      ]
    })
    // A computer that is in no list of servers, such as a Linux inside another computer's Windows.
    const others = hostIds.flatMap((hostId, index): TeamComputerView[] =>
      known.some(({ servers }) => servers.some((server) => server.hostId === hostId))
        ? []
        : [
            {
              id: hostId,
              label: names[index] ?? hostId,
              hosts: [hostOf(hostId)],
              state: live.includes(hostId) ? 'on' : 'off',
              heardAt: undefined
            }
          ]
    )
    return [...listed, ...others]
  }, [known, hostIds, bots, groups, names, live])

  const homes = useBotHomeWorkspaces(bots, groups)
  const inputs = useMemo(
    () =>
      homes.map((home) => {
        const hostId = getRepoExecutionHostId(home)
        const owns = (each: Bot | BotGroup): boolean =>
          each.folderWorkspaceId === home.id && each.hostId === hostId
        return { home, bot: bots.find(owns) ?? null, owner: bots.find(owns) ?? groups.find(owns) }
      }),
    [homes, bots, groups]
  )
  const workers = useBotHomeWorkers(inputs)
  const busy = useMemo(
    () =>
      new Map(
        inputs.flatMap(({ owner }, index): [string, number][] => {
          const entry = workers[index]
          if (!owner || !entry) {
            return []
          }
          const counts = countLiveBotWorkspaces(entry.workerStatuses)
          return [[botRefKey(owner), counts.working + counts.permission]]
        })
      ),
    [inputs, workers]
  )
  return { bots, computers, busy }
}
