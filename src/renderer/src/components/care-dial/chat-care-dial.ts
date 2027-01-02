// What the chat's model button knows about the dial, and how a turn is written.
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
import { sameOwnSetup, type OwnSetup } from './own-setups'
import type { ChatCareControl } from './use-chat-care-dial'
import type { ContextPick } from './use-chat-context'
import { contextChoice } from '#shared/team/context-sizes'

/** What a step sets; a pick of any of these is an own choice. */
const STEP_OPTIONS = ['model', 'effort', 'ultracode', 'context']

const modelChoices = (model: SessionOptionDescriptor) =>
  model.kind.type === 'select' ? model.kind.choices : []

/** The steps of one agent in this chat, and what the person chose there themselves. */
export type CareSide = {
  agent: CareAgent
  /** Null for an own choice, and for an agent this chat does not go to. */
  step: CareStep | null
  missing: readonly CareStep[]
  turn: (step: CareStep) => void
  own: { setup: OwnSetup; inUse: boolean; missing: boolean; turn: () => void } | null
}

export type ChatCareDial = {
  /** Null for an own choice. */
  step: CareStep | null
  /** Null for an agent without steps. */
  side: (agent: string) => CareSide | null
  /** Call for each pick made outside the steps. */
  noteOwnPick: (optionId: string) => void
  /** What runs now by the person's own choice, to offer again later. */
  ownNow: { agent: CareAgent; setup: OwnSetup } | null
  /** The switcher, whose picks of an agent are own choices too. */
  harnessSwitch: NativeChatHarnessSwitchControl | null
}

export function chatCareDial({
  dial,
  agent: ownAgent,
  harnessSwitch,
  model,
  options,
  set,
  onOwnPick
}: {
  dial: ChatCareControl
  agent: string | undefined
  harnessSwitch: NativeChatHarnessSwitchControl | null
  model: SessionOptionDescriptor
  options: readonly SessionOptionDescriptor[]
  set: (descriptor: SessionOptionDescriptor, value: SessionOptionValue) => void
  /** The person chose for this agent outside the steps. */
  onOwnPick: (agent: CareAgent) => void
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
  const listed = modelChoices(model)
  const sizeOf = (of: string, id: string) =>
    dial.context && contextChoice(dial.context.answer, of, id)

  const ownSetup = (): OwnSetup | null => {
    if (agent === null || step !== null || setup.model === undefined) {
      return null
    }
    const size = sizeOf(agent, setup.model)
    return {
      model: setup.model,
      ...(setup.effort === undefined ? {} : { effort: setup.effort }),
      ...(setup.ultracode === 'true' ? { ultracode: true } : {}),
      ...(size?.isOwn ? { context: size.size } : {})
    }
  }
  const now = ownSetup()
  const ownNow = agent !== null && now ? { agent, setup: now } : null

  const applyLive = (wanted: OwnSetup, listedModel: string): void => {
    // The model first, so its level applies to it.
    set(model, listedModel)
    const effort = options.find(({ id }) => id === 'effort')
    if (effort && wanted.effort !== undefined) {
      set(effort, wanted.effort)
    }
    const ultracode = options.find(({ id }) => id === 'ultracode')
    if (
      ultracode?.kind.type === 'boolean' &&
      ultracode.kind.currentValue !== Boolean(wanted.ultracode)
    ) {
      set(ultracode, Boolean(wanted.ultracode))
    }
  }

  const turnTo = (to: CareAgent, wanted: OwnSetup, next: CareStep | null): void => {
    // Left behind for a step, an own choice stays one click away.
    if (next !== null && ownNow && model.valueSource !== 'default') {
      dial.own.remember(ownNow.agent, ownNow.setup)
    }
    // A step runs its model as the Team page has it.
    const size = sizeOf(to, wanted.model)
    if (size && wanted.context !== undefined) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: kept from a choice of these sizes; the host refuses another.
      dial.context?.choose(size.model, wanted.context as ContextPick)
    } else if (size?.isOwn) {
      dial.context?.choose(size.model, 'team')
    }
    if (to !== activeAgent) {
      dial.choose(to, next)
      void harnessSwitch?.switchTo(to, {
        model: wanted.model,
        ...(wanted.effort === undefined ? {} : { effort: wanted.effort }),
        ...(wanted.ultracode ? { ultracode: 'true' } : {})
      })
      return
    }
    const current = running?.model
    const id = careModelId(wanted.model)
    // A chat with the long window keeps it.
    const value =
      next !== null && current && careModelId(current) === id
        ? current
        : (listed.find((choice) => choice.value === wanted.model)?.value ??
          listed.find((choice) => careModelId(choice.value) === id)?.value ??
          wanted.model)
    dial.choose(to, next, next === null ? undefined : value)
    if (!pending) {
      applyLive(wanted, value)
      return
    }
    // Back from another agent: first that pick goes.
    void harnessSwitch?.switchTo(to).then((saved) => {
      if (saved) {
        applyLive(wanted, value)
      }
    })
  }

  return {
    step,
    ownNow,
    side: (of) => {
      if (!isCareAgent(of)) {
        return null
      }
      const here = of === agent
      const isGone = (id: string): boolean =>
        of === activeAgent &&
        listed.length > 0 &&
        !listed.some(({ value }) => careModelId(value) === careModelId(id))
      const own = dial.own.setups[of]
      return {
        agent: of,
        step: here ? step : null,
        missing: CARE_STEPS.filter((candidate) => isGone(CARE_SETUPS[of][candidate].model)),
        turn: (next) => turnTo(of, CARE_SETUPS[of][next], next),
        own: own
          ? {
              setup: own,
              inUse: here && ownNow !== null && sameOwnSetup(own, ownNow.setup),
              missing: isGone(own.model),
              turn: () => turnTo(of, own, null)
            }
          : null
      }
    },
    noteOwnPick: (optionId) => {
      if (agent === null || !STEP_OPTIONS.includes(optionId)) {
        return
      }
      onOwnPick(agent)
      if (dial.choice !== null) {
        dial.choose(agent, null)
      }
    },
    harnessSwitch: harnessSwitch && {
      ...harnessSwitch,
      switchTo: (next, picked, label) => {
        if (isCareAgent(next) && next !== activeAgent) {
          onOwnPick(next)
          if (dial.choice !== null) {
            dial.choose(next, null)
          }
        }
        return harnessSwitch.switchTo(next, picked, label)
      }
    }
  }
}
