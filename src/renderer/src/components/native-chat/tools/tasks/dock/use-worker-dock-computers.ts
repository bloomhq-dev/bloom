// Which computers the listed work runs on, from what each start answered.
import { useContext, useMemo } from 'react'
import {
  useKnowsOtherComputers,
  workerComputerKey,
  workerPlaceOfRunsOn,
  type ShownComputer,
  type WorkerComputer
} from '@/components/bots/answer-card/worker-computer'
import type { Translate } from '@/i18n/use-translate'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useAppStoreFieldsWhen, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId
} from '#shared/execution-host/execution-host'
import { compareWorkerDockCardRows } from './worker-dock-card-order'
import type { WorkerDockIdentity } from './worker-dock-groups'
import { WorkerDockHost } from './use-worker-dock-place'
import type { WorkerDockRowView } from './WorkerDockRow'

export type WorkerDockComputer = WorkerComputer & { key: string }

export type WorkerDockComputers = {
  /** In the order of their most pressing work. */
  list: readonly WorkerDockComputer[]
  keyOf: ReadonlyMap<string, string>
}

const isWorker = (kind: string | undefined): boolean => kind === undefined || kind === 'worker'

/** Null when there is nothing to say: no workers, all on this computer with no other known, or a host
 *  too old to tell where one of them is. */
export function useWorkerDockComputers(
  identities: readonly WorkerDockIdentity[],
  rows: ReadonlyMap<string, WorkerDockRowView>
): WorkerDockComputers | null {
  const chatHostId = useContext(WorkerDockHost)
  const environments = useAppStoreKey('runtimeEnvironments')
  const knowsOthers = useKnowsOtherComputers()
  // Subagents and commands are part of the chat itself, so only workers have a computer here.
  const listed = useMemo(
    () =>
      identities.flatMap((identity) => {
        const row = rows.get(identity.id)
        if (!isWorker(identity.kind ?? row?.kind)) {
          return []
        }
        const environmentId = row?.hostEnvironmentId
        const runsOn =
          identity.runsOn ??
          row?.runsOn ??
          (environmentId ? { environmentId, name: row?.hostName } : undefined)
        return [{ identity, runsOn, cloud: identity.cloud }]
      }),
    [identities, rows]
  )
  const worktreeIds = useMemo(
    () => listed.flatMap(({ runsOn }) => runsOn?.worktreeId ?? []),
    [listed]
  )
  const worktreeHosts = useAppStoreFieldsWhen(
    worktreeIds.length > 0,
    workspaceOwnerKeys,
    (state) =>
      worktreeIds.map((id) => getKnownExecutionHostIdForWorktree(state, id) ?? '').join('\n'),
    ''
  )
  return useMemo(() => {
    const hosts = worktreeHosts.split('\n')
    const hostOf = new Map(worktreeIds.map((id, at) => [id, hosts[at]]))
    const groups = new Map<string, WorkerDockComputer>()
    const keyOf = new Map<string, string>()
    const ordered = [...listed].sort((a, b) => compareWorkerDockCardRows(a.identity, b.identity))
    for (const { identity, runsOn, cloud } of ordered) {
      if (!runsOn && !cloud) {
        // A start with no workspace yet has not answered; anything else unplaced is a guess.
        if (identity.state === 'starting') {
          continue
        }
        return null
      }
      const worktreeHost = runsOn?.worktreeId
        ? normalizeExecutionHostId(hostOf.get(runsOn.worktreeId))
        : null
      const place = cloud ? null : workerPlaceOfRunsOn(runsOn ?? {}, chatHostId, worktreeHost)
      const key = place ? workerComputerKey(place, environments) : `cloud:${cloud}`
      const starting = identity.state === 'starting'
      const known = groups.get(key)
      if (!known) {
        groups.set(key, { key, place, cloud, starting })
      } else {
        groups.set(key, {
          ...known,
          place: known.place ?? place,
          starting: known.starting && starting
        })
      }
      keyOf.set(identity.id, key)
    }
    const list = [...groups.values()]
    const onlyHere = list.every(({ key }) => key === LOCAL_EXECUTION_HOST_ID)
    return list.length === 0 || (onlyHere && !knowsOthers) ? null : { list, keyOf }
  }, [listed, worktreeIds, worktreeHosts, chatHostId, environments, knowsOthers])
}

/** While nothing at the one computer runs yet, the chip counts what is starting and only names it. */
export function workerDockStartingWords(
  t: Translate,
  shown: ShownComputer | null,
  label: string,
  count: number
): { label: string; shown: ShownComputer | null } {
  const name = shown?.server?.contact === 'on' ? shown.server.name : undefined
  const running = t('components.native-chat.workerDock.runningCount', '{{count}} running', {
    count
  })
  return shown?.starting && name && label === running
    ? {
        label: t('components.native-chat.workerDock.startingCount', '{{count}} starting', {
          count
        }),
        shown: { ...shown, words: name }
      }
    : { label, shown }
}

/** How several computers are counted; empty for one, which is named instead. */
export function workerDockComputersWords(
  t: Translate,
  computers: WorkerDockComputers | null
): string {
  const count = computers?.list.length ?? 0
  return count > 1
    ? t('components.native-chat.workerDock.computerCount', '{{count}} computers', {
        count,
        defaultValue_one: '{{count}} computer'
      })
    : ''
}
