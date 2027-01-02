// The chat's model menu, with made-up lists. It holds what the host would, so clicks really count.
import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type {
  SessionOptionDescriptor,
  SessionOptionSelectChoice,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import { careChoice, type CareChoice, type CareStep } from '#shared/care-dial/care-dial'
import type { ChatContextAnswer } from '#shared/rpc-contract/chat-context/chat-context-rpc-results'
import {
  AGENTS,
  entryOf,
  levelsOf,
  LISTS,
  MANY,
  type Agent,
  type Model
} from './care-dial-fixture-lists'
import { sameOwnSetup, type OwnSetups } from './own-setups'
import { NativeChatSessionOptionPickers } from '../native-chat/session/options/controls/NativeChatSessionOptionPickers'
import type { NativeChatHarnessSwitchControl } from '../native-chat/session/options/structured/use-native-chat-harness-switch'

const select = (
  id: string,
  category: 'model' | 'thought_level',
  currentValue: string,
  choices: SessionOptionSelectChoice[],
  settable: boolean
): SessionOptionDescriptor => ({
  id,
  category,
  label: id === 'model' ? 'Model' : 'Effort',
  transport: 'agent-session',
  settable,
  valueSource: 'applied',
  kind: { type: 'select', currentValue, choices }
})
const toggle = (id: string, label: string, currentValue: boolean): SessionOptionDescriptor => ({
  id,
  category: 'mode',
  label,
  transport: 'agent-session',
  settable: true,
  valueSource: 'applied',
  kind: { type: 'boolean', currentValue }
})

const NOT_STARTED: ChatContextAnswer = { team: {}, chat: {}, running: false, started: null }

const NO_OWN: OwnSetups = {}

function ChatFrame({
  step,
  agent = 'claude',
  model,
  settable = true,
  models = LISTS[agent],
  context: startContext = NOT_STARTED,
  switches = true,
  closed,
  own: startOwn = NO_OWN,
  effort: startEffort = 'high',
  tall,
  under
}: {
  step: CareStep | null
  agent?: Agent
  model?: string
  settable?: boolean
  models?: readonly Model[]
  context?: ChatContextAnswer
  /** Off as on an older host: one list, without the makers. */
  switches?: boolean
  closed?: boolean
  /** The last own choice, per agent. */
  own?: OwnSetups
  effort?: string
  /** Room above the button for the stacked menu, as in a real chat. */
  tall?: boolean
  /** The box at the top, so the menu opens under it. */
  under?: boolean
}): React.JSX.Element {
  const [choice, setChoice] = useState<CareChoice | null>(
    step && careChoice(agent === 'codex' ? 'codex' : 'claude', step)
  )
  const [entries] = useState(() =>
    AGENTS.map((each) => entryOf(each, each === agent ? models : undefined))
  )
  const [own, setOwn] = useState(startOwn)
  const [answer, setAnswer] = useState(startContext)
  const [pendingSwitch, setPendingSwitch] =
    useState<NativeChatHarnessSwitchControl['pendingSwitch']>(null)
  const [pickedLabel, setPickedLabel] = useState<string>()
  const [setup, setSetup] = useState<Record<string, SessionOptionValue>>({
    model: choice?.model ?? model ?? models[0]![0],
    effort: choice?.effort ?? startEffort,
    ultracode: false,
    fastMode: false
  })
  const snapshot = [
    select(
      'model',
      'model',
      String(setup.model),
      models.map(([value, label, description]) => ({ value, label, description })),
      settable
    ),
    ...(levelsOf(agent, String(setup.model)).length === 0
      ? []
      : [
          select(
            'effort',
            'thought_level',
            String(setup.effort),
            levelsOf(agent, String(setup.model)),
            settable
          )
        ]),
    ...(agent === 'claude'
      ? [
          toggle('ultracode', 'Ultracode', setup.ultracode === true),
          toggle('fastMode', 'Fast', setup.fastMode === true)
        ]
      : [])
  ]
  const pickedTargetSelection = pendingSwitch
    ? {
        agent: pendingSwitch.agent,
        options: {
          ...(pendingSwitch.model ? { model: pendingSwitch.model } : {}),
          ...(pendingSwitch.effort ? { effort: pendingSwitch.effort } : {})
        }
      }
    : undefined
  return (
    <div
      data-native-chat-root
      style={tall ? { minHeight: 700 } : under ? { justifyContent: 'flex-start' } : undefined}
      className="native-chat-appearance flex min-h-[460px] flex-col justify-end bg-chat-pane p-3"
    >
      <div className="flex items-center justify-end rounded-xl border border-chat-composer-border bg-chat-composer-surface px-2.5 py-2 shadow-xs">
        <NativeChatSessionOptionPickers
          surface={{
            getSnapshot: () => snapshot,
            subscribe: () => () => {},
            setOption: async (id, value) => {
              setSetup((current) => ({ ...current, [id]: value }))
              return { ok: true, snapshot }
            },
            invokeAction: async () => ({ ok: true, snapshot })
          }}
          snapshot={snapshot}
          isWorking={false}
          agent={agent}
          harnessSwitch={
            switches
              ? {
                  activeAgent: agent,
                  pendingSwitch,
                  pickedTargetSelection,
                  selectedAgent: pendingSwitch?.agent ?? agent,
                  switching: false,
                  entries,
                  hidePendingSwitchNotice: true,
                  targetModelLabel: pickedLabel,
                  switchTo: async (next, options, label) => {
                    setPickedLabel(label)
                    setPendingSwitch(next === agent ? null : { agent: next, ...options })
                    return true
                  }
                }
              : null
          }
          careDial={{
            choice,
            own: {
              setups: own,
              remember: (of, next) =>
                setOwn((current) =>
                  sameOwnSetup(current[of], next) ? current : { ...current, [of]: next }
                )
            },
            context: {
              answer,
              refresh: () => {},
              choose: (id, size) =>
                setAnswer((current) => {
                  const { [id]: _before, ...others } = current.chat
                  return { ...current, chat: size === 'team' ? others : { ...others, [id]: size } }
                })
            },
            choose: (next, to) => setChoice(to && careChoice(next, to))
          }}
          defaultOpen={!closed}
        />
      </div>
    </div>
  )
}

/** Each coloured ground lies under what is chosen. */
const checkGrounds = (): void => {
  for (const ground of document.querySelectorAll('[data-sliding-ground]:not([hidden])')) {
    const on = ground.parentElement!.querySelector('[aria-pressed="true"], [aria-checked="true"]')!
    const [a, b] = [ground, on].map((each) => each.getBoundingClientRect())
    check(
      Math.abs(a!.left - b!.left) < 1 &&
        Math.abs(a!.top - b!.top) < 1 &&
        Math.abs(a!.width - b!.width) < 1,
      `A ground lies at ${a!.left},${a!.top} and not at ${b!.left},${b!.top} under ${on.textContent}`
    )
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 250))
const pressed = (): string | undefined =>
  document.querySelector('[data-care-step][aria-pressed="true"]')?.getAttribute('data-care-step') ??
  undefined
const click = (selector: string, text: string): void => {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find((each) =>
    each.textContent.includes(text)
  )
  if (!found) {
    throw new Error(`There is no ${text}`)
  }
  found.click()
}
const maker = (name: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[role="tab"][aria-label="${name}"]`)!
const clickMaker = (name: string): void => maker(name).click()
const chosenRadio = (text: string): boolean =>
  [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].some(
    ({ textContent }) => textContent === text
  )
const check = (holds: boolean, what: string): void => {
  if (!holds) {
    throw new Error(what)
  }
}

const WIDE = { width: 680, look: 'studio' } as const
const NARROW = { width: 380, look: 'studio' } as const
const OWN: OwnSetups = {
  claude: { model: 'claude-fable-5-2', effort: 'high', context: 1_000_000 }
}

export const step = defineFixture({ ...WIDE, render: () => <ChatFrame step="balanced" /> })
export const stepWithOwn = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step="balanced" own={OWN} />
})
export const stepNarrow = defineFixture({
  ...NARROW,
  render: () => <ChatFrame step="balanced" own={OWN} tall />
})
/** Not the look Bloom has, to see that the menu holds without it. */
export const otherLook = defineFixture({
  width: 680,
  render: () => <ChatFrame step="balanced" own={OWN} />
})

const running: ChatContextAnswer = {
  team: {},
  chat: { 'claude-opus-5-6': 1_000_000 },
  running: true,
  started: { team: {}, chat: {} }
}
export const ownModel = defineFixture({
  ...WIDE,
  render: () => (
    <ChatFrame
      step={null}
      context={running}
      own={{ claude: { model: 'claude-opus-5-6', effort: 'high', context: 1_000_000 } }}
    />
  )
})
export const opensUnder = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step="balanced" own={OWN} under />
})
export const oneLevel = defineFixture({
  ...WIDE,
  render: () => (
    <ChatFrame
      step={null}
      model="claude-haiku-5-5"
      own={{ claude: { model: 'claude-haiku-5-5' } }}
    />
  )
})
export const codex = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step="balanced" agent="codex" />
})
export const grok = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step={null} agent="grok" effort="medium" />
})

const provider = <ChatFrame step={null} agent="opencode" />
export const providerModel = defineFixture({ ...WIDE, render: () => provider })
export const providerModelNarrow = defineFixture({ ...NARROW, render: () => provider })
export const manyModels = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step={null} agent="opencode" models={MANY} tall />
})

/** Claude on a step, and the person picks a model of a provider: the step is left. */
export const providerPicked = defineFixture({
  ...WIDE,
  interact: async () => {
    await settle()
    clickMaker('OpenCode')
    await settle()
    click('[cmdk-item]', 'DeepSeek V4.1 Flash 1214')
    await settle()
    clickMaker('Claude')
    await settle()
    check(pressed() === undefined, 'A pick of another model should leave the step')
    clickMaker('OpenCode')
    await settle()
  },
  render: () => <ChatFrame step="balanced" />
})

export const modelGone = defineFixture({
  ...WIDE,
  render: () => (
    <ChatFrame step={null} models={LISTS.claude.filter(([, name]) => name !== 'Sonnet 5.6')} />
  )
})

export const withoutMakers = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step="thorough" switches={false} />
})

/** Five makers after each other: their signs, and the edges of the menu, stay where they were. */
export const makersStay = defineFixture({
  ...WIDE,
  interact: async () => {
    const places = (): string =>
      [document.querySelector('[role="dialog"]'), ...document.querySelectorAll('[role="tab"]')]
        .map((each) => {
          const { left, right, bottom } = each!.getBoundingClientRect()
          return [left, right, bottom].map(Math.round).join()
        })
        .join(' ')
    await settle()
    const before = places()
    for (const name of ['OpenCode', 'Codex', 'Grok', 'Claude', 'OpenCode']) {
      const { left, top } = maker(name).getBoundingClientRect()
      clickMaker(name)
      await settle()
      checkGrounds()
      check(places() === before, `The signs moved for ${name}: ${before} to ${places()}`)
      check(
        document.elementFromPoint(left + 13, top + 13)?.closest('[role="tab"]') === maker(name),
        `The pointer should still be on ${name}`
      )
    }
  },
  render: () => <ChatFrame step="balanced" own={OWN} tall />
})

/** The two sides follow each other, by keyboard and by mouse, and an own choice comes back. */
export const sidesFollow = defineFixture({
  ...WIDE,
  interact: async () => {
    const press = (key: string) =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      )
    await settle()
    check(
      pressed() === 'balanced' && Boolean(document.activeElement?.hasAttribute('data-care-step')),
      `The focus should start on Balanced, not ${document.activeElement?.outerHTML}`
    )
    click('[role="radio"]', '1M')
    await settle()
    check(pressed() === 'own', 'A context of your own should leave the step')
    click('[data-care-step="own"]', 'Opus 5.6 Medium, 1M')
    document.querySelector<HTMLElement>('[data-care-step="balanced"]')?.focus()
    press('ArrowDown')
    press('Enter')
    await settle()
    check(document.querySelector('[role="dialog"]') === null, 'Enter should close the menu')
    document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.click()
    await settle()
    check(pressed() === 'thorough', `The dial should be on Thorough, not ${pressed()}`)
    check(chosenRadio('400k'), 'A step should bring back the size of the Team page')
    click('[data-care-step="own"]', 'Your own')
    await settle()
    check(
      pressed() === 'own' && chosenRadio('1M') && chosenRadio('Medium'),
      'Your own should put back its model, level and context'
    )
    click('[cmdk-item]', 'Haiku')
    await settle()
    click('[data-care-step="own"]', 'Haiku 5.5')
    checkGrounds()
    press('ArrowRight')
    check(
      document.activeElement?.hasAttribute('cmdk-input') === true,
      'The right arrow should go to the search'
    )
  },
  render: () => <ChatFrame step="balanced" />
})

/** Press the button, slide to Thorough, let go. */
export const pressAndSlide = defineFixture({
  ...WIDE,
  interact: async () => {
    const button = document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!
    const at = (type: string, on: Element) => {
      const { left, top, width, height } = on.getBoundingClientRect()
      const where = { clientX: left + width / 2, clientY: top + height / 2 }
      const event = { ...where, bubbles: true, cancelable: true, pointerType: 'mouse' }
      on.dispatchEvent(new PointerEvent(type, event))
    }
    at('pointerdown', button)
    await settle()
    const row = document.querySelector('[data-care-step="thorough"]')
    check(row !== null, 'A press should open the menu')
    at('pointerup', row!)
    await settle()
    check(document.querySelector('[role="dialog"]') === null, 'Letting go on a step closes it')
    at('pointerdown', button)
    at('pointerup', button)
    button.click()
    await settle()
    check(pressed() === 'thorough', `The step should be Thorough, not ${pressed()}`)
  },
  render: () => <ChatFrame step="balanced" closed />
})

/** What stands in the search, over the whole menu. */
export const searched = defineFixture({
  ...WIDE,
  interact: async () => {
    await settle()
    const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'gpt')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    check(document.querySelectorAll('[cmdk-item]').length === 3, 'Codex has three models')
  },
  render: () => <ChatFrame step="balanced" own={OWN} />
})

export const buttons = defineFixture({
  ...WIDE,
  render: () => (
    <div className="[&>*]:min-h-0">
      <ChatFrame step="balanced" closed />
      <ChatFrame step={null} closed />
      <ChatFrame step={null} context={running} closed />
      <ChatFrame step={null} agent="opencode" closed />
    </div>
  )
})
