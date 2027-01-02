import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  isDisconnectedRuntimeHostState,
  isRuntimeHostKnownUnreachable,
  runtimeHostConnectionStateForEntry
} from '@/runtime/hosts/connections/runtime-host-connection-state'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { runtimeEnvironmentById } from '@/runtime/hosts/runtime-environment-catalog-index'
import { useSharedBotHostOf } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import {
  selectRuntimeAwareSshStatus,
  selectRuntimeAwareSshTargetRemoved
} from '@/store/slices/ssh/runtime-environment-ssh-selectors'
import { useAppStoreFieldsWhen, useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import {
  isEphemeralVmRuntimeEnvironment,
  isWslHostRuntimeEnvironment
} from '#shared/remote-runtime/host-catalog/runtime-environments'
import { onDemandServerKind } from '#shared/remote-runtime/ssh/managed-orcad-ssh-owner'
import { cloudProviderOfName, type CloudProviderId } from '#shared/cloud-machines/cloud-machines'
import type { RuntimeEnvironmentStatus } from '#shared/remote-runtime/host-status/runtime-host-status'
import { useIsCloudMachineAsleep } from '../../cloud-machines/use-cloud-machines'
import { sshHostMark } from '../../sidebar/workspace-card/host/ssh-host-mark'

/** Where a worker runs, as its row knows it. */
export type WorkerPlace = {
  hostId: ExecutionHostId
  /** The paired server that reaches an SSH host, when this computer does not itself. */
  sshEnvironmentId?: string | null
  /** The bot's own server's name for it, where this computer has none. */
  hostName?: string | null
}

export type WorkerServer = {
  /** As the owner named it; null when nothing names it. */
  name: string | null
  /** `asleep`: a cloud machine nobody works on now, which wakes when it is opened. */
  contact: 'on' | 'connecting' | 'off' | 'asleep'
  /** Its workers do not need this computer: a paired server runs them itself, over SSH this app does. */
  goesOn: boolean
  /** When it was last heard, as far as is known. */
  heardAt: number | undefined
  /** A machine at this cloud provider, which then is its name. */
  cloud?: CloudProviderId
}

const SSH_FIELDS = [
  'runtimeStatusByEnvironmentId',
  'sshConnectionStates',
  'sshStateByEnvironment',
  'sshTargetLabels',
  'removedSshTargetLabels',
  'sshTargetsHydrated'
] as const

/** Nothing answers there now. */
export const isServerOff = (entry: RuntimeEnvironmentStatus | undefined): boolean =>
  isRuntimeHostKnownUnreachable(entry?.snapshot) ||
  isDisconnectedRuntimeHostState(runtimeHostConnectionStateForEntry(entry))

/** Being reached again after contact, or for the first time. */
const isServerBeingReached = (entry: RuntimeEnvironmentStatus | undefined): boolean => {
  const state = entry && runtimeHostConnectionStateForEntry(entry)
  return state === 'checking' || state === 'reconnecting'
}

/** A machine's server is named "InstaBox VM 1a2b3c4d"; people hear only the kind. */
function namedServer(
  name: string | null,
  isOnDemand: boolean
): { name: string | null; cloud?: CloudProviderId } {
  if (name === null) {
    return { name }
  }
  const kind = onDemandServerKind(name)
  const cloud = isOnDemand || kind !== name ? cloudProviderOfName(kind) : null
  return { name: kind, ...(cloud ? { cloud } : {}) }
}

const lastAnswerOf = (entry: RuntimeEnvironmentStatus | undefined): number | undefined =>
  entry?.snapshot?.lastAnswerAt

/** The other computer a worker runs on; null for this one, a WSL distro on it included. */
export function useWorkerServer(place: WorkerPlace | null): WorkerServer | null {
  const t = useTranslate()
  const hostId = place?.hostId ?? LOCAL_EXECUTION_HOST_ID
  const sshEnvironmentId = place?.sshEnvironmentId ?? null
  const host = isPairedWebClientWindow() ? null : parseExecutionHostId(hostId)
  const environmentId = host?.kind === 'runtime' ? host.environmentId : null
  const targetId = host?.kind === 'ssh' ? host.targetId : null
  const isElsewhere = environmentId !== null || targetId !== null
  const sharedHost = useSharedBotHostOf(hostId)
  const environment = useAppStoreKeyWhen(
    environmentId !== null,
    'runtimeEnvironments',
    (environments) =>
      environmentId ? runtimeEnvironmentById(environments, environmentId) : undefined,
    undefined
  )
  const label = useAppStoreFieldsWhen(
    isElsewhere,
    EXECUTION_HOST_LABEL_FIELDS,
    (state) => selectExecutionHostDisplayLabel(state, hostId, { sshEnvironmentId, t }),
    ''
  )
  const off = useRuntimeHostStatusSelector(environmentId, isServerOff)
  const isBeingReached = useRuntimeHostStatusSelector(environmentId, isServerBeingReached)
  const lastAnswerAt = useRuntimeHostStatusSelector(environmentId, lastAnswerOf)
  const isAsleep = useIsCloudMachineAsleep(
    off && environment !== undefined && isEphemeralVmRuntimeEnvironment(environment)
      ? environmentId
      : null
  )
  const sshMark = useAppStoreFieldsWhen(
    targetId !== null,
    SSH_FIELDS,
    (state) =>
      targetId === null
        ? null
        : sshHostMark(
            selectRuntimeAwareSshStatus(
              state,
              state.runtimeStatusByEnvironmentId,
              sshEnvironmentId,
              targetId
            ),
            selectRuntimeAwareSshTargetRemoved(
              state,
              state.runtimeStatusByEnvironmentId,
              sshEnvironmentId,
              targetId
            ),
            false
          ),
    null
  )
  if (!isElsewhere || (environment && isWslHostRuntimeEnvironment(environment))) {
    return null
  }
  if (targetId !== null) {
    return {
      ...namedServer(label === targetId ? (place?.hostName ?? label) : label, false),
      contact: sshMark === 'host' ? 'on' : sshMark === 'connecting' ? 'connecting' : 'off',
      goesOn: false,
      heardAt: undefined
    }
  }
  const isKnown = Boolean(environment || sharedHost)
  const isOnDemand = environment !== undefined && isEphemeralVmRuntimeEnvironment(environment)
  return {
    ...namedServer(label === environmentId ? (place?.hostName ?? null) : label, isOnDemand),
    // A server only the bot's own one reaches: this computer cannot say how it is.
    contact: isKnown && off ? (isAsleep ? 'asleep' : 'off') : isBeingReached ? 'connecting' : 'on',
    goesOn: isKnown && !isOnDemand,
    // The record on disk is kept to the minute, for a server that has not answered since the start.
    heardAt: lastAnswerAt ?? environment?.lastUsedAt ?? undefined
  }
}
