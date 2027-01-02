// The computer on the step that started a worker, from what that start answered.
import { createContext, useContext, useMemo } from 'react'
import {
  useKnowsOtherComputers,
  useShownComputer,
  workerComputerKey,
  workerPlaceOfRunsOn,
  type ShownComputer
} from '@/components/bots/answer-card/worker-computer'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { cloudProviderOfName } from '#shared/cloud-machines/cloud-machines'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '#shared/execution-host/execution-host'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { onDemandServerKind } from '#shared/remote-runtime/ssh/managed-orcad-ssh-owner'

const NONE: ReadonlySet<string> = new Set()

/** Starts that an earlier start of the same turn has already named the computer of. */
export const NativeChatRepeatedStartComputers = createContext<ReadonlySet<string>>(NONE)

export function useRepeatedStartComputers(
  slots: readonly NativeChatTranscriptSlot[]
): ReadonlySet<string> {
  // Kept by what it says, so a reply that streams redraws no start.
  const ids = useMemo(() => repeatedStartIds(slots), [slots])
  return useMemo(() => (ids ? new Set(ids.split('\n')) : NONE), [ids])
}

/** One key per computer the start named; null where it named none. */
function startedOn({ agentStartRunsOn: runsOn }: NativeChatMessage): string | null {
  if (!runsOn) {
    return null
  }
  const kind = runsOn.name ? onDemandServerKind(runsOn.name) : ''
  return cloudProviderOfName(kind) ?? runsOn.environmentId ?? runsOn.sshTargetId ?? 'here'
}

function repeatedStartIds(slots: readonly NativeChatTranscriptSlot[]): string {
  const repeated: string[] = []
  let named: string | null = null
  const messages = slots.flatMap((slot) =>
    slot.kind === 'message' ? (slot.updates ?? [slot.message]) : []
  )
  for (const message of messages) {
    if (message.agentStart) {
      const key = startedOn(message)
      if (key !== null && key === named) {
        repeated.push(message.id)
      }
      named = key
    } else if (message.role === 'user' && !message.from) {
      named = null
    }
  }
  return repeated.join('\n')
}

function useStartPlace(message: NativeChatMessage | undefined, target?: RuntimeClientTarget) {
  const knowsOthers = useKnowsOtherComputers()
  const environments = useAppStoreKey('runtimeEnvironments')
  const runsOn = message?.agentStartRunsOn
  const chatHostId =
    target?.kind === 'environment'
      ? toRuntimeExecutionHostId(target.environmentId)
      : LOCAL_EXECUTION_HOST_ID
  const place = runsOn ? workerPlaceOfRunsOn(runsOn, chatHostId, null) : null
  const said =
    place && (knowsOthers || workerComputerKey(place, environments) !== LOCAL_EXECUTION_HOST_ID)
  // The step is a record of where it started, not of how that computer is now.
  return said ? { place, starting: false, past: true } : null
}

export function useNativeChatStartComputer(
  message: NativeChatMessage,
  target: RuntimeClientTarget | undefined
): ShownComputer | null {
  const repeated = useContext(NativeChatRepeatedStartComputers).has(message.id)
  return useShownComputer(useStartPlace(repeated ? undefined : message, target))
}

/** Of the starts folded into one line: their computer, or how many there were. */
export function useNativeChatFoldStartComputer(
  updates: readonly NativeChatMessage[],
  target: RuntimeClientTarget | undefined
): { one: ShownComputer | null; several: number } {
  const repeated = useContext(NativeChatRepeatedStartComputers)
  const starts = updates.filter((message) => message.agentStart && message.agentStartRunsOn)
  const count = new Set(starts.map(startedOn)).size
  const first = starts[0]
  const one = count === 1 && first && !repeated.has(first.id) ? first : undefined
  return {
    one: useShownComputer(useStartPlace(one, target)),
    several: count > 1 ? count : 0
  }
}
