import { useImperativeHandle } from 'react'
import type {
  SessionOptionDescriptor,
  SessionOptionsCliUpdate,
  SessionOptionValue
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import type { NativeChatOptionPickerRequest } from './native-chat-option-picker-request'
import { steppedEffortLevel } from '#shared/native-chat/input/session-options/native-chat-effort-levels'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'
import type { NativeChatSessionOptionPickersProps } from './NativeChatSessionOptionPickers'
export type SessionOptionPopoverProps = {
  stepEffortRef?: NativeChatSessionOptionPickersProps['stepEffortRef']
  demandModelCatalog?: () => void
  checkCliUpdate?: () => void
  cliUpdate?: SessionOptionsCliUpdate
  model: SessionOptionDescriptor
  options: readonly SessionOptionDescriptor[]
  isWorking: boolean
  /** Only the descriptor being saved holds its write controls. */
  pendingIds: ReadonlySet<string>
  request: NativeChatOptionPickerRequest | null
  onSet: (descriptor: SessionOptionDescriptor, value: SessionOptionValue) => void
  onAction: (descriptor: SessionOptionDescriptor) => void
  focusComposer?: () => void
  harnessSwitch?: NativeChatHarnessSwitchControl | null
  agent?: string
  careDial?: NativeChatSessionOptionPickersProps['careDial']
  executionHostId?: string
  defaultOpen?: boolean
}

export function useEffortShortcut(
  { stepEffortRef, model, pendingIds, isWorking, onSet }: SessionOptionPopoverProps,
  effort: SessionOptionDescriptor | undefined,
  harnessSwitch: SessionOptionPopoverProps['harnessSwitch'],
  open: boolean
): void {
  useImperativeHandle(stepEffortRef, () => (direction: 1 | -1) => {
    if (
      open ||
      harnessSwitch?.pendingSwitch ||
      harnessSwitch?.queuedSwitch ||
      harnessSwitch?.switching ||
      !effort ||
      (isWorking && effort.transport !== 'agent-session')
    ) {
      return false
    }
    const next = steppedEffortLevel(effort, direction)
    if (next === undefined) {
      return false
    }
    if (next === null || pendingIds.has(effort.id) || pendingIds.has(model.id)) {
      return true
    }
    onSet(effort, next)
    return true
  })
}
