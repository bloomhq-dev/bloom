// The computer a worker runs on as one quiet word with its sign, in a chat.
import {
  connectedProviders,
  useCloudMachines
} from '@/components/cloud-machines/use-cloud-machines'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { runtimeEnvironmentById } from '@/runtime/hosts/runtime-environment-catalog-index'
import type { AppState } from '@/store/types'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import {
  cloudProviderOfName,
  CLOUD_PROVIDER_NAMES,
  type CloudProviderId
} from '#shared/cloud-machines/cloud-machines'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import type { WorkerRunsOn } from '#shared/orchestration/workers/worker-runs-on'
import {
  isEphemeralVmRuntimeEnvironment,
  isWslHostRuntimeEnvironment
} from '#shared/remote-runtime/host-catalog/runtime-environments'
import { onDemandServerKind } from '#shared/remote-runtime/ssh/managed-orcad-ssh-owner'
import { ServerGlyph, thisComputer } from './ServerSign'
import { useWorkerServer, type WorkerPlace, type WorkerServer } from './worker-server'

/** Whether there is any computer besides this one to tell it apart from. */
export function useKnowsOtherComputers(): boolean {
  const hasServer = useAppStoreFieldsWhen(
    true,
    ['runtimeEnvironments', 'sshTargetLabels'],
    (state) =>
      state.runtimeEnvironments.some((entry) => !isWslHostRuntimeEnvironment(entry)) ||
      state.sshTargetLabels.size > 0,
    false
  )
  const hasCloud = connectedProviders(useCloudMachines()).length > 0
  return hasServer || hasCloud
}

/** Where `runsOn` says, on the screen of a chat that `chatHostId` has. */
export function workerPlaceOfRunsOn(
  runsOn: WorkerRunsOn,
  chatHostId: ExecutionHostId,
  worktreeHostId: ExecutionHostId | null
): WorkerPlace {
  const chat = parseExecutionHostId(chatHostId)
  const sshEnvironmentId = chat?.kind === 'runtime' ? chat.environmentId : null
  if (runsOn.environmentId) {
    return { hostId: toRuntimeExecutionHostId(runsOn.environmentId), hostName: runsOn.name }
  }
  if (runsOn.sshTargetId) {
    return {
      hostId: toSshExecutionHostId(runsOn.sshTargetId),
      sshEnvironmentId,
      hostName: runsOn.name
    }
  }
  return { hostId: worktreeHostId ?? chatHostId, sshEnvironmentId }
}

/** One key per word the person reads: all machines of a cloud provider are one. */
export function workerComputerKey(
  place: WorkerPlace,
  environments: AppState['runtimeEnvironments']
): string {
  const host = parseExecutionHostId(place.hostId)
  if (host?.kind !== 'runtime') {
    return place.hostId
  }
  const environment = runtimeEnvironmentById(environments, host.environmentId)
  if (environment && isWslHostRuntimeEnvironment(environment)) {
    return LOCAL_EXECUTION_HOST_ID
  }
  const name = environment?.name ?? place.hostName
  const kind = name ? onDemandServerKind(name) : ''
  const isMachine = environment ? isEphemeralVmRuntimeEnvironment(environment) : kind !== name
  const cloud = isMachine ? cloudProviderOfName(kind) : null
  return cloud ? `cloud:${cloud}` : place.hostId
}

/** A computer as a chat names it; a machine still being made has only its provider. */
export type WorkerComputer = {
  /** Null for a machine that is not there yet. */
  place: WorkerPlace | null
  cloud?: CloudProviderId
  /** Everything listed there is still being started. */
  starting: boolean
  /** Said of work that began there: the name alone, however that computer is now. */
  past?: boolean
}

function computerWords(
  server: Pick<WorkerServer, 'name' | 'contact'>,
  starting: boolean,
  t: Translate
): string {
  const name = server.name ?? t('bots.server.unnamed', 'another computer')
  switch (server.contact) {
    case 'on':
      return starting
        ? t('bots.server.word.starting', 'Starting on {{server}}', { server: name })
        : name
    case 'connecting':
      return t('bots.server.word.connecting', 'Connecting to {{server}}', { server: name })
    case 'asleep':
      return t('bots.server.word.asleep', '{{server}} is asleep', { server: name })
    case 'off':
      return t('bots.server.word.off', '{{server}} cannot be reached', { server: name })
  }
}

/** This computer standing alone, which in some languages differs from "on this Mac". */
function hereWords(t: Translate): string {
  const { isServer, isMac } = thisComputer(t)
  return isServer
    ? t('bots.server.word.thisServer', 'this server')
    : isMac
      ? t('bots.server.word.thisMac', 'this Mac')
      : t('bots.server.word.thisComputer', 'this computer')
}

export type ShownComputer = { words: string; server: WorkerServer | null; starting: boolean }

export function useShownComputer(computer: WorkerComputer | null): ShownComputer | null {
  const t = useTranslate()
  const reached = useWorkerServer(computer?.place ?? null)
  if (!computer) {
    return null
  }
  const { starting } = computer
  const server =
    (reached && computer.past ? { ...reached, contact: 'on' as const } : reached) ??
    (computer.place || !computer.cloud
      ? null
      : {
          name: CLOUD_PROVIDER_NAMES[computer.cloud],
          contact: 'on' as const,
          cloud: computer.cloud,
          goesOn: true,
          heardAt: undefined
        })
  return {
    words: server ? computerWords(server, starting, t) : hereWords(t),
    server,
    starting
  }
}

export function WorkerComputerWord({
  shown,
  className
}: {
  shown: ShownComputer
  className?: string
}): React.JSX.Element {
  const { Icon } = thisComputer(useTranslate())
  return (
    <span
      data-worker-computer={shown.server?.contact ?? 'here'}
      className={cn('flex min-w-0 items-center gap-1 font-normal text-muted-foreground', className)}
    >
      {shown.server ? (
        <ServerGlyph server={shown.server} />
      ) : (
        <Icon aria-hidden className="size-3 shrink-0" />
      )}
      <span className="min-w-0 truncate" title={shown.words}>
        {shown.words}
      </span>
    </span>
  )
}
