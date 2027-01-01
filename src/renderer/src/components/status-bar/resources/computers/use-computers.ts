import { useMemo, useSyncExternalStore } from 'react'
import { isServerOff } from '@/components/bots/answer-card/worker-server'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { runtimeHostConnectionStateForEntry } from '@/runtime/hosts/connections/runtime-host-connection-state'
import { runtimeEnvironmentById } from '@/runtime/hosts/runtime-environment-catalog-index'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { runtimeHostStatusEntry } from '@/store/slices/runtime-status/views/runtime-host-status-entry'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getLocalExecutionHostLabel,
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { getHostSettingOverride } from '#shared/execution-host/host-setting-overrides'
import { isWslHostRuntimeEnvironment } from '#shared/remote-runtime/host-catalog/runtime-environments'
import { runtimeStatusForOverall } from '#shared/remote-runtime/host-status/runtime-host-connection-state'
import type { RuntimeEnvironmentStatus } from '#shared/remote-runtime/host-status/runtime-host-status'
import {
  isFollowableRelayedWslHost,
  isLoadableRelayedWslHost,
  isRemovedRelayedWslHost,
  relayedWslHostOf,
  subscribeRelayedWslHosts
} from '#shared/remote-runtime/relay/relayed-wsl-hosts'
import { useMachineLabels, type MachineLabel } from '../../usage/use-usage-host-options'
import { groupSameComputers, readSamePairs, type ServerPair } from './same-computer'

export type ComputerServer = {
  hostId: ExecutionHostId
  /** Null for this computer itself. */
  environmentId: string | null
  /** How the loads and the pairs name it. */
  id: string
  label: string
  contact: 'on' | 'connecting' | 'off' | 'needs-update'
  heardAt: number | undefined
  isMac: boolean
}

export type Computer = {
  /** The id of its first server. */
  id: string
  label: string
  isThis: boolean
  servers: readonly ComputerServer[]
}

/** The name of this computer in a list: as the person named it, else in plain words. */
function thisComputerName(given: string | undefined, t: Translate): string {
  if (given) {
    return given
  }
  return getLocalExecutionHostLabel() === 'Local Mac'
    ? t('resourceManager.computers.thisMac', 'This Mac')
    : t('resourceManager.computer.title', 'This computer')
}

/** What a relayed WSL host's paired machine says of it; null leaves it to the status, as for any server. */
function relayedContact(
  hostId: ExecutionHostId,
  environmentId: string
): ComputerServer['contact'] | null {
  const relayed = relayedWslHostOf(hostId)
  if (!relayed) {
    return isRemovedRelayedWslHost(environmentId) ? 'off' : null
  }
  if (relayed.needsUpdate) {
    return 'needs-update'
  }
  if (isFollowableRelayedWslHost(relayed)) {
    return null
  }
  return isLoadableRelayedWslHost(relayed) && !relayed.idle ? 'connecting' : 'off'
}

function contactOf(entry: RuntimeEnvironmentStatus | undefined): ComputerServer['contact'] {
  if (entry?.snapshot?.blockedReason === 'incompatible') {
    return 'needs-update'
  }
  if (isServerOff(entry)) {
    return 'off'
  }
  const status = runtimeStatusForOverall(runtimeHostConnectionStateForEntry(entry))
  return status === 'connected' ? 'on' : status === 'connecting' ? 'connecting' : 'off'
}

/** Of several servers on one computer: the name the person gave, else the plainest one they paired it under. */
export function nameOfComputer(servers: readonly { label: string; isRenamed: boolean }[]): string {
  const renamed = servers.find((server) => server.isRenamed)
  const plainest = servers.find(({ label }) =>
    servers.every((other) => other.label.toLowerCase().includes(label.toLowerCase()))
  )
  return (renamed ?? plainest ?? servers[0]).label
}

/** WSL distros share one Linux but not one disk, and a person sees them apart. */
const neverTwice = (
  pairs: readonly ServerPair[],
  wsl: ReadonlySet<string>
): readonly ServerPair[] => pairs.filter(([a, b]) => !wsl.has(a) && !wsl.has(b))

/** This computer first, then every paired one once, in the order they were paired. */
export function useComputers(
  /** The active workspace's computer; a paired machine's own WSL host is in no list of servers. */
  followed: { hostId: ExecutionHostId | null; label: string | null },
  pairs: readonly ServerPair[] = readSamePairs()
): Computer[] {
  const t = useTranslate()
  const labels = useMachineLabels()
  const settings = useAppStoreKey('settings')
  const environments = useAppStoreKey('runtimeEnvironments')
  const statuses = useRuntimeStatusByEnvironmentId()
  const host = parseExecutionHostId(followed.hostId)
  const relayedId =
    host?.kind === 'runtime' && !labels.some(({ hostId }) => hostId === host.id)
      ? host.environmentId
      : null
  const relayed = useSyncExternalStore(subscribeRelayedWslHosts, () =>
    relayedId ? relayedContact(toRuntimeExecutionHostId(relayedId), relayedId) : null
  )
  const followedLabel = followed.label
  return useMemo(() => {
    const machines: MachineLabel[] = relayedId
      ? [
          ...labels,
          {
            hostId: toRuntimeExecutionHostId(relayedId),
            environmentId: relayedId,
            label: followedLabel ?? relayedId
          }
        ]
      : labels
    const wsl = new Set<string>(relayedId ? [relayedId] : [])
    const byId = new Map<string, ComputerServer & { isRenamed: boolean }>()
    for (const { hostId, environmentId, label } of machines) {
      const given = getHostSettingOverride(settings, hostId, 'displayLabel')
      if (environmentId === null) {
        const name = given || settings?.machineName?.trim() || undefined
        byId.set(LOCAL_EXECUTION_HOST_ID, {
          hostId,
          environmentId,
          id: LOCAL_EXECUTION_HOST_ID,
          label: thisComputerName(name, t),
          contact: 'on',
          heardAt: undefined,
          isMac: getLocalExecutionHostLabel() === 'Local Mac',
          isRenamed: true
        })
        continue
      }
      const environment = runtimeEnvironmentById(environments, environmentId)
      if (environment && isWslHostRuntimeEnvironment(environment)) {
        wsl.add(environmentId)
      }
      const entry = runtimeHostStatusEntry(statuses, environmentId)
      byId.set(environmentId, {
        hostId,
        environmentId,
        id: environmentId,
        label,
        contact: (environmentId === relayedId ? relayed : null) ?? contactOf(entry),
        heardAt: entry?.snapshot?.lastAnswerAt ?? environment?.lastUsedAt ?? undefined,
        isMac: (entry?.snapshot?.status?.hostPlatform ?? environment?.hostPlatform) === 'darwin',
        isRenamed: Boolean(given)
      })
    }
    return groupSameComputers([...byId.keys()], neverTwice(pairs, wsl)).map((group) => {
      const servers = group.flatMap((id) => byId.get(id) ?? [])
      return {
        id: group[0],
        label: nameOfComputer(servers),
        isThis: group.includes(LOCAL_EXECUTION_HOST_ID),
        servers
      }
    })
  }, [labels, settings, environments, statuses, relayedId, relayed, followedLabel, pairs, t])
}
