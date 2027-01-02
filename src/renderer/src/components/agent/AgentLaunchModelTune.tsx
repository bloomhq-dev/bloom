import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { savedModelLabel } from '#shared/agent-session/options/model-catalog/model-id-label'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import type { AgentPickerEdit } from '#shared/agent-launch/picker/agent-launch-picker-edits'
import type { AgentPickerEntry } from '#shared/agent-launch/picker/agent-launch-picker'
import { optionEdit } from './AgentLaunchSetupFooter'
import { agentLongestLevelCount } from './agent-launch-setup-state'

export type ModelTuneParts = {
  agent: string
  /** None while the agent keeps its own default. */
  model: string | undefined
  label: string
  options: readonly SessionOptionDescriptor[]
  /** Some model of this agent has levels. */
  thinks: boolean
  loading: boolean
  busy: boolean
  onSet: (option: SessionOptionDescriptor, value: SessionOptionValue) => void
}

/** Gives the shown model's levels and switches to the menu that draws them, in its own place. */
export function AgentLaunchModelTune({
  entry,
  agent,
  label,
  name,
  currentModel,
  optionRows,
  loading,
  busy,
  slot,
  tune,
  onEdit
}: {
  entry: AgentPickerEntry | undefined
  agent: string
  /** The agent's name, for while it keeps its own model. */
  label: string
  name: string | undefined
  currentModel: string | undefined
  optionRows: readonly SessionOptionDescriptor[]
  loading: boolean
  busy: boolean
  slot: HTMLElement | null | undefined
  tune: (parts: ModelTuneParts) => ReactNode
  onEdit: (edit: AgentPickerEdit) => void
}): ReactNode {
  return slot
    ? createPortal(
        tune({
          agent,
          model: currentModel,
          label: name ?? (currentModel ? savedModelLabel(agent, currentModel) : label),
          options: optionRows,
          thinks: entry ? agentLongestLevelCount(entry) > 0 : optionRows.length > 0,
          loading,
          busy,
          onSet: (option, value) => {
            const edit = optionEdit(entry, option, value, currentModel)
            if (edit && !busy) {
              onEdit(edit)
            }
          }
        }),
        slot
      )
    : null
}
