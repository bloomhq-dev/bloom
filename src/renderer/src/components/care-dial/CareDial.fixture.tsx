// The chat's model menu, with made-up lists. It holds what the host would, so clicks really count.
import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { AgentPickerEntry } from '#shared/agent-launch/picker/agent-launch-picker'
import type {
  SessionOptionDescriptor,
  SessionOptionSelectChoice,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import { careChoice, type CareChoice, type CareStep } from '#shared/care-dial/care-dial'
import type { ChatContextAnswer } from '#shared/rpc-contract/chat-context/chat-context-rpc-results'
import { NativeChatSessionOptionPickers } from '../native-chat/session/options/controls/NativeChatSessionOptionPickers'
import type { NativeChatHarnessSwitchControl } from '../native-chat/session/options/structured/use-native-chat-harness-switch'

type Model = readonly [id: string, name: string]

const LISTS = {
  claude: [
    ['claude-opus-5-6', 'Opus 5.6'],
    ['claude-sonnet-5-6', 'Sonnet 5.6'],
    ['claude-haiku-5-5', 'Haiku 5.5'],
    ['claude-fable-5-2', 'Fable 5.2'],
    ['claude-opus-5-5', 'Opus 5.5']
  ],
  codex: [
    ['gpt-6.2-sol', 'GPT-6.2-Sol'],
    ['gpt-6.1-terra', 'GPT-6.1-Terra'],
    ['gpt-6-luna', 'GPT-6-Luna']
  ],
  opencode: [
    ['relace/deepseek-ai/DeepSeek-V4.1-Flash-1214', 'Relace / DeepSeek V4.1 Flash 1214'],
    [
      'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214',
      'Vercel Token Pass / DeepSeek V4.1 Flash 1214'
    ],
    ['routerplus/deepseek-v4.1-flash-1214', 'RouterPlus / DeepSeek V4.1 Flash 1214'],
    ['opencode-go/deepseek-v4.1-flash', 'OpenCode Go / DeepSeek V4.1 Flash']
  ],
  grok: [['grok-5', 'Grok 5']]
} satisfies Record<string, readonly Model[]>
type Agent = keyof typeof LISTS

const NAMES: Record<Agent, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  grok: 'Grok'
}
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((value) => ({
  value,
  label: value === 'xhigh' ? 'XHigh' : value.charAt(0).toUpperCase() + value.slice(1)
}))

const entryOf = (agent: Agent): AgentPickerEntry => ({
  agent,
  label: NAMES[agent],
  rows: [],
  surfaces: ['chat'],
  defaultSurface: 'chat',
  terminal: {},
  structured: {},
  catalog: {
    origin: 'probe',
    fetchedAt: 1,
    models: LISTS[agent].map(([id, label], index) => ({
      id,
      label,
      isDefault: index === 0,
      efforts: agent === 'opencode' ? [] : LEVELS,
      ...(agent === 'claude'
        ? {
            supportsFastMode: true,
            chatEfforts: [{ value: 'ultracode', label: 'Ultracode' }],
            ultracodeAtAnyLevel: true as const
          }
        : {})
    }))
  },
  catalogRead: 'settled'
})
const ENTRIES = (['claude', 'codex', 'opencode', 'grok'] as const).map(entryOf)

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

function ChatFrame({
  step,
  agent = 'claude',
  model,
  settable = true,
  models = LISTS[agent],
  context: startContext = NOT_STARTED,
  switches = true,
  closed,
  tall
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
  /** Room above the button for the stacked menu, as in a real chat. */
  tall?: boolean
}): React.JSX.Element {
  const [choice, setChoice] = useState<CareChoice | null>(step && careChoice('claude', step))
  const [answer, setAnswer] = useState(startContext)
  const [pendingSwitch, setPendingSwitch] =
    useState<NativeChatHarnessSwitchControl['pendingSwitch']>(null)
  const [pickedLabel, setPickedLabel] = useState<string>()
  const [setup, setSetup] = useState<Record<string, SessionOptionValue>>({
    model: choice?.model ?? model ?? models[0]![0],
    effort: choice?.effort ?? 'high',
    ultracode: false,
    fastMode: false
  })
  const snapshot = [
    select(
      'model',
      'model',
      String(setup.model),
      models.map(([value, label]) => ({ value, label })),
      settable
    ),
    ...(agent === 'opencode'
      ? []
      : [select('effort', 'thought_level', String(setup.effort), LEVELS, settable)]),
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
      style={tall ? { minHeight: 700 } : undefined}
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
                  entries: ENTRIES,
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
const check = (holds: boolean, what: string): void => {
  if (!holds) {
    throw new Error(what)
  }
}

const WIDE = { width: 680, look: 'studio' } as const
const NARROW = { width: 360, look: 'studio' } as const

export const step = defineFixture({ ...WIDE, render: () => <ChatFrame step="balanced" /> })
export const stepNarrow = defineFixture({
  ...NARROW,
  render: () => <ChatFrame step="balanced" tall />
})

const running: ChatContextAnswer = {
  team: {},
  chat: { 'claude-opus-5-6': 1_000_000 },
  running: true,
  started: { team: {}, chat: {} }
}
export const ownModel = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step={null} context={running} />
})
export const ownModelNarrow = defineFixture({
  ...NARROW,
  render: () => <ChatFrame step={null} context={running} tall />
})
export const codexModel = defineFixture({
  ...WIDE,
  render: () => <ChatFrame step={null} agent="codex" />
})

const provider = <ChatFrame step={null} agent="opencode" />
export const providerModel = defineFixture({ ...WIDE, render: () => provider })
export const providerModelNarrow = defineFixture({ ...NARROW, render: () => provider })

/** Claude on a step, and the person picks a model of a provider: the step is left. */
export const providerPicked = defineFixture({
  ...WIDE,
  interact: async () => {
    await settle()
    click('[role="tab"]', 'OpenCode')
    await settle()
    click('[cmdk-item]', 'DeepSeek V4.1 Flash 1214')
    await settle()
    check(pressed() === undefined, 'A pick of another model should leave the step')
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

/** The two sides follow each other, by keyboard and by mouse. */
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
    check(pressed() === undefined, 'A context of your own should leave the step')
    document.querySelector<HTMLElement>('[data-care-step="balanced"]')?.focus()
    press('ArrowDown')
    press('Enter')
    await settle()
    check(document.querySelector('[role="dialog"]') === null, 'Enter should close the menu')
    document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.click()
    await settle()
    check(pressed() === 'thorough', `The dial should be on Thorough, not ${pressed()}`)
    check(
      [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].some(
        ({ textContent }) => textContent === '400k'
      ),
      'A step should bring back the size of the Team page'
    )
    press('ArrowRight')
    check(
      document.activeElement?.hasAttribute('cmdk-input') === true,
      'The right arrow should go to the search'
    )
  },
  render: () => <ChatFrame step="balanced" />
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
