import { useState } from 'react'
import type { AgentPickerParts } from '@/components/agent/AgentLaunchPickerDropdown'
import type { ModelTuneParts } from '@/components/agent/AgentLaunchModelTune'
import type { CareSide, ChatCareDial } from '@/components/care-dial/chat-care-dial'
import { CareDialSteps } from '@/components/care-dial/CareDialSteps'
import { AgentVariantIcon } from '@/components/agent/icons/AgentVariantIcon'
import { Button } from '@/components/ui/button'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import type {
  SessionOptionDescriptor,
  SessionOptionsCliUpdate,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import { effortSliderLevels } from '#shared/native-chat/input/session-options/native-chat-effort-levels'
import {
  nativeChatModelPillLabel,
  nativeChatSessionOptionActionLabel
} from '#shared/native-chat/input/session-options/native-chat-session-option-labels'
import { NativeChatHarnessSwitcherPopover } from '../controls/NativeChatHarnessSwitcherPopover'
import { NativeChatModelCombobox } from '../controls/NativeChatModelCombobox'
import { isEffortLevels } from '../controls/NativeChatSessionOptionRows'
import { NativeChatSessionOptionWriteGroup } from '../controls/NativeChatSessionOptionWriteGroup'
import type { nativeChatMenuContext } from '../controls/native-chat-menu-context'
import { sayNativeChatSessionOptionTranslated as say } from '../controls/native-chat-session-option-labels-text'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'
import { ModelMenuFrame } from './ModelMenuFrame'
import { ModelTune } from './ModelTune'

const NO_IDS: ReadonlySet<string> = new Set()

const countedSide = ({ turn, own, ...side }: CareSide, count: () => void): CareSide => ({
  ...side,
  turn: (step) => {
    count()
    turn(step)
  },
  own: own && {
    ...own,
    turn: () => {
      count()
      own.turn()
    }
  }
})

type NativeChatModelMenuProps = {
  /** Null on a host without steps. */
  care: ChatCareDial | null
  harnessSwitch: NativeChatHarnessSwitchControl | null
  agent: string | undefined
  model: SessionOptionDescriptor
  modelReason: string | null
  options: readonly SessionOptionDescriptor[]
  pendingIds: ReadonlySet<string>
  cliUpdate?: SessionOptionsCliUpdate
  onActiveCliUpdated?: () => void
  context: Pick<ReturnType<typeof nativeChatMenuContext>, 'contextRow' | 'contextOf'>
  onSet: (descriptor: SessionOptionDescriptor, value: SessionOptionValue) => void
  onAction: (descriptor: SessionOptionDescriptor) => void
  onNotePick: () => void
  onClose: () => void
  /** Closes only the opening a slow save belongs to. */
  onSaved: () => void
}

/** What the model button of a chat opens: care and cost, the makers' models, thinking and context. */
export function NativeChatModelMenu(props: NativeChatModelMenuProps): React.JSX.Element {
  const { care, harnessSwitch, model, context } = props
  const active = harnessSwitch?.activeAgent ?? props.agent ?? ''
  const [turns, setTurns] = useState(0)
  const stepsOf = (agent: string): React.ReactNode => {
    const side = care?.side(agent)
    return side ? (
      <CareDialSteps
        side={countedSide(side, () => setTurns((count) => count + 1))}
        disabledReason={
          agent !== active || harnessSwitch?.pendingSwitch || model.settable
            ? null
            : (props.modelReason ?? '')
        }
        onNotePick={props.onNotePick}
        onClose={props.onClose}
      />
    ) : null
  }
  const chosen = care ? { step: care.step } : undefined
  if (!harnessSwitch) {
    return <OneMakerMenu {...props} steps={stepsOf(active)} chosen={chosen} />
  }
  return (
    <NativeChatHarnessSwitcherPopover
      harnessSwitch={care?.harnessSwitch ?? harnessSwitch}
      model={model}
      options={props.options}
      pendingIds={props.pendingIds}
      cliUpdate={props.cliUpdate}
      onActiveCliUpdated={props.onActiveCliUpdated}
      onSetOption={props.onSet}
      onClose={props.onSaved}
      onNotePick={props.onNotePick}
      chosen={chosen}
      turns={turns}
      contextRow={context.contextRow}
      tune={(parts: ModelTuneParts) => (
        <ModelTune
          name={parts.label}
          options={parts.options}
          {...context.contextOf(parts.agent, parts.model)}
          thinks={parts.thinks}
          loading={parts.loading}
          pendingIds={parts.busy ? new Set(parts.options.map(({ id }) => id)) : NO_IDS}
          onSet={parts.onSet}
          onAction={props.onAction}
        />
      )}
      arrange={(parts: AgentPickerParts, notes) => (
        <ModelMenuFrame
          agent={parts.agent}
          steps={stepsOf(parts.agent)}
          models={<div ref={parts.modelsRef} data-agent-launch-setup="" />}
          tuneRef={parts.tuneRef}
          notes={notes}
          signs={parts.agents}
          name={parts.label}
          search={<div ref={parts.searchRef} />}
          searching={parts.searching}
          hasOptions={care !== null}
          onClose={props.onClose}
        />
      )}
    />
  )
}

/** A chat that stays with its agent: the same menu, without the other makers. */
function OneMakerMenu({
  agent,
  model,
  modelReason,
  options,
  pendingIds,
  context,
  care,
  steps,
  chosen,
  onSet,
  onAction,
  onClose,
  cliUpdate
}: NativeChatModelMenuProps & {
  steps: React.ReactNode
  chosen: { step: ChatCareDial['step'] } | undefined
}): React.JSX.Element {
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null)
  const [searching, setSearching] = useState(false)
  const lists = model.kind.type === 'select' && !model.action
  const current =
    model.kind.type === 'select' && model.valueSource !== 'unknown'
      ? (model.fallbackModel ?? model.kind.currentValue)
      : undefined
  const effort = options.find(isEffortLevels)
  const name = agent ? structuredAgentLabel(agent) : ''
  return (
    <ModelMenuFrame
      agent={agent ?? ''}
      steps={steps}
      models={
        model.kind.type === 'select' && !model.action ? (
          <NativeChatModelCombobox
            agent={agent}
            choices={model.kind.choices}
            currentValue={model.fallbackModel ?? model.kind.currentValue}
            readOnly={!model.settable}
            readOnlyReason={modelReason}
            busy={pendingIds.has(model.id)}
            onSelect={(value) => onSet(model, value)}
            cliUpdate={cliUpdate}
            chosen={chosen}
            searchSlot={searchSlot}
            onSearching={setSearching}
          />
        ) : (
          <NativeChatSessionOptionWriteGroup
            busy={pendingIds.has(model.id)}
            className="flex flex-col p-1"
          >
            {modelReason && !model.settable ? (
              <div className="px-2 py-1 text-xs text-muted-foreground">{modelReason}</div>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={!model.settable}
              className="w-full justify-start"
              onClick={() => onAction(model)}
            >
              {nativeChatSessionOptionActionLabel(model, say)}
            </Button>
          </NativeChatSessionOptionWriteGroup>
        )
      }
      tune={
        <ModelTune
          name={nativeChatModelPillLabel(model, say, name)}
          options={options}
          {...context.contextOf(agent ?? '', current)}
          thinks={
            effort?.kind.type === 'select' &&
            effortSliderLevels(effort.kind.choices).stops.length > 0
          }
          loading={false}
          pendingIds={pendingIds}
          onSet={onSet}
          onAction={onAction}
        />
      }
      notes={context.contextRow}
      signs={agent ? <AgentSign agent={agent} /> : null}
      name={name}
      search={lists ? <div ref={setSearchSlot} /> : null}
      searching={searching}
      hasOptions={care !== null}
      onClose={onClose}
    />
  )
}

const AgentSign = ({ agent }: { agent: string }): React.JSX.Element => (
  <span aria-hidden className="grid size-[26px] shrink-0 place-items-center">
    <AgentVariantIcon agent={agent} size={15} />
  </span>
)
