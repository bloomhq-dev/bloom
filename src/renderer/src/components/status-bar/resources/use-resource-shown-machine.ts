import { useMemo } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { useRuntimeHostResources } from '../host-connections/use-runtime-host-resources'
import {
  useLocalMachineLabel,
  useMachineLabels,
  useUsageMachine,
  type UsageMachineView
} from '../usage/use-usage-host-options'

const POLL_MS = 2_000

export function useResourceShownMachine(
  open: boolean,
  resourceViewActive: boolean,
  /** The server whose everything is open in the Computers tab; null while its list shows. */
  openedHostId: ExecutionHostId | null
) {
  const usageMachine = useUsageMachine(open)
  // A browser client's one machine is its paired server; the computer it runs on can't be read.
  const hasMachineList = !isPairedWebClientWindow()
  const opened = hasMachineList && resourceViewActive ? openedHostId : null
  const openedLabel = useMachineLabels().find(({ hostId }) => hostId === opened)?.label
  const shownHost = parseExecutionHostId(opened ?? usageMachine.shownHostId)
  // SSH workspaces run through this computer's relay, so they show this computer.
  const serverEnvironmentId = shownHost?.kind === 'runtime' ? shownHost.environmentId : null
  const localLabel = useLocalMachineLabel(open)
  const machine = useMemo<UsageMachineView>(() => {
    if (opened) {
      return {
        ...usageMachine,
        shownHostId: opened,
        shownLabel: openedLabel ?? usageMachine.followLabel
      }
    }
    return serverEnvironmentId || usageMachine.shownHostId === LOCAL_EXECUTION_HOST_ID
      ? usageMachine
      : { ...usageMachine, shownHostId: LOCAL_EXECUTION_HOST_ID, shownLabel: localLabel }
  }, [usageMachine, serverEnvironmentId, localLabel, opened, openedLabel])
  const showsMachineList = hasMachineList && openedHostId === null
  // The list reads its own light samples, so a machine's processes are swept only once it is opened.
  const machineViewActive = resourceViewActive && !showsMachineList
  const server = useRuntimeHostResources(machineViewActive, serverEnvironmentId, POLL_MS)
  const t = useTranslate()
  const serverProblem =
    server.result && server.result.status !== 'sampled' ? server.result.status : null
  const value0 = machine.shownLabel ?? serverEnvironmentId ?? ''
  return {
    machine,
    /** The status bar says whose numbers it has while the work is on another computer. */
    isWorkElsewhere: parseExecutionHostId(usageMachine.shownHostId)?.kind === 'runtime',
    followedMachineHostId:
      usageMachine.followHostId === null ||
      parseExecutionHostId(usageMachine.followHostId)?.kind === 'runtime'
        ? usageMachine.followHostId
        : LOCAL_EXECUTION_HOST_ID,
    hasMachineList,
    showsMachineList,
    machineViewActive,
    localLabel,
    serverEnvironmentId,
    serverHostId: serverEnvironmentId ? toRuntimeExecutionHostId(serverEnvironmentId) : null,
    serverSnapshot: server.result?.status === 'sampled' ? server.result.snapshot : null,
    serverProblem,
    serverUnknownReason:
      serverProblem === 'unreachable'
        ? t(
            'auto.components.status.bar.ResourceUsageStatusSegment.8a0472ab54',
            "Couldn't reach {{value0}}; its resources are unknown.",
            { value0 }
          )
        : serverProblem === 'update-required'
          ? t(
              'auto.components.status.bar.ResourceUsageStatusSegment.1ea066b73f',
              'Update {{value0}} to see its resources.',
              { value0 }
            )
          : undefined,
    refreshServer: server.refresh,
    showLocalMachine: () => appStoreActions.setUsageMachine(LOCAL_EXECUTION_HOST_ID)
  }
}
