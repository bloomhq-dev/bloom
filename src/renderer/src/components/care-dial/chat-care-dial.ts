// What the chat's model button knows about the dial, and how a turn is written.
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import {
  CARE_SETUPS,
  CARE_STEPS,
  careChoiceHolds,
  careModelId,
  isCareAgent,
  type CareAgent,
  type CareStep
} from '#shared/care-dial/care-dial'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import { harnessSwitcherValue } from '../native-chat/session/options/controls/native-chat-harness-switcher-options'
import type { NativeChatHarnessSwitchControl } from '../native-chat/session/options/structured/use-native-chat-harness-switch'
import type { ChatCareControl } from './use-chat-care-dial'
import { contextChoice } from '#shared/team/context-sizes'

/** What a step sets; a pick of any of these is an own choice. */
const STEP_OPTIONS = ['model', 'effort', 'ultracode', 'context']

const modelChoices = (model: SessionOptionDescriptor) =>
  model.kind.type === 'select' ? model.kind.choices : []

export type ChatCareDial = {
  agent: CareAgent | null
  /** The agent's name while it has no steps. */
  agentWithoutSteps: string | null
  /** Null for an own choice. */
  step: CareStep | null
  missing: readonly CareStep[]
  turn: (step: CareStep) => void
  /** Call for each pick made outside the steps. */
  noteOwnPick: (optionId: string) => void
  /** The switcher, whose picks of an agent are own choices too. */
  harnessSwitch: NativeChatHarnessSwitchControl | null
}

export function chatCareDial({
  dial,
  agent: ownAgent,
  harnessSwitch,
  model,
  options,
  set
}: {
  dial: ChatCareControl
  agent: string | undefined
  harnessSwitch: NativeChatHarnessSwitchControl | null
  model: SessionOptionDescriptor
  options: readonly SessionOptionDescriptor[]
  set: (descriptor: SessionOptionDescriptor, value: SessionOptionValue) => void
}): ChatCareDial {
  const activeAgent = harnessSwitch?.activeAgent ?? ownAgent ?? ''
  const pending = harnessSwitch?.pendingSwitch ?? null
  const shownAgent = pending?.agent ?? harnessSwitch?.selectedAgent ?? activeAgent
  const agent = isCareAgent(shownAgent) ? shownAgent : null
  const running = harnessSwitcherValue(undefined, activeAgent, [model, ...options])?.choices
  const setup = pending
    ? { model: pending.model, effort: pending.effort, ultracode: pending.ultracode }
    : { ...running?.options, model: running?.model }
  const step = careChoiceHolds(dial.choice, agent, setup) ? dial.choice.step : null
  const listed = pending ? [] : modelChoices(model)
  return {
    agent,
    agentWithoutSteps: agent === null ? structuredAgentLabel(shownAgent) : null,
    step,
    missing:
      agent === null || listed.length === 0
        ? []
        : CARE_STEPS.filter(
            (candidate) =>
              !listed.some(
                ({ value }) => careModelId(value) === CARE_SETUPS[agent][candidate].model
              )
          ),
    turn: (next) => {
      if (agent === null) {
        return
      }
      const wanted = CARE_SETUPS[agent][next]
      // A step runs its model as the Team page has it.
      const size = dial.context && contextChoice(dial.context.answer, agent, wanted.model)
      if (size?.isOwn) {
        dial.context?.choose(size.model, 'team')
      }
      if (pending) {
        dial.choose(agent, next)
        void harnessSwitch?.switchTo(agent, { ...wanted })
        return
      }
      const current = running?.model
      // A chat with the long window keeps it.
      const value =
        current && careModelId(current) === wanted.model
          ? current
          : (listed.find((choice) => choice.value === wanted.model)?.value ??
            listed.find((choice) => careModelId(choice.value) === wanted.model)?.value ??
            wanted.model)
      dial.choose(agent, next, value)
      // The model first, so its level applies to it.
      set(model, value)
      const effort = options.find(({ id }) => id === 'effort')
      if (effort) {
        set(effort, wanted.effort)
      }
      const ultracode = options.find(({ id }) => id === 'ultracode')
      if (ultracode?.kind.type === 'boolean' && ultracode.kind.currentValue) {
        set(ultracode, false)
      }
    },
    noteOwnPick: (optionId) => {
      if (agent !== null && dial.choice !== null && STEP_OPTIONS.includes(optionId)) {
        dial.choose(agent, null)
      }
    },
    harnessSwitch: harnessSwitch && {
      ...harnessSwitch,
      switchTo: (next, picked, label) => {
        if (dial.choice !== null && isCareAgent(next) && next !== activeAgent) {
          dial.choose(next, null)
        }
        return harnessSwitch.switchTo(next, picked, label)
      }
    }
  }
}
