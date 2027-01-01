import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import { careChoice, type CareChoice, type CareStep } from '#shared/care-dial/care-dial'
import { NativeChatSessionOptionPickers } from '../native-chat/session/options/controls/NativeChatSessionOptionPickers'

const MODELS = [
  { value: 'claude-opus-5-6', label: 'Opus 5.6' },
  { value: 'claude-sonnet-5-6', label: 'Sonnet 5.6' },
  { value: 'claude-haiku-5-5', label: 'Haiku 5.5' }
]
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'].map((value) => ({
  value,
  label: value === 'xhigh' ? 'XHigh' : value.charAt(0).toUpperCase() + value.slice(1)
}))

const select = (
  id: string,
  category: 'model' | 'thought_level',
  currentValue: string,
  choices: { value: string; label: string }[],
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

/** Holds what the host would, so a click in the fixture really turns the dial. */
function DialFrame({
  step,
  agent = 'claude',
  settable = true,
  models = MODELS,
  closed
}: {
  step: CareStep | null
  agent?: string
  settable?: boolean
  models?: typeof MODELS
  closed?: boolean
}): React.JSX.Element {
  const [choice, setChoice] = useState<CareChoice | null>(step && careChoice('claude', step))
  const [setup, setSetup] = useState<Record<string, SessionOptionValue>>({
    model: choice?.model ?? 'claude-opus-5-6',
    effort: choice?.effort ?? 'high'
  })
  const snapshot = [
    select('model', 'model', String(setup.model), models, settable),
    select('effort', 'thought_level', String(setup.effort), LEVELS, settable)
  ]
  return (
    <div className="native-chat-appearance flex min-h-[320px] flex-col justify-end bg-chat-pane p-4">
      <div className="flex items-center justify-end rounded-xl border border-chat-composer-border bg-chat-composer-surface px-2.5 py-2 shadow-xs">
        <NativeChatSessionOptionPickers
          surface={{
            getSnapshot: () => snapshot,
            subscribe: () => () => {},
            setOption: async (id, value) => {
              setSetup((held) => ({ ...held, [id]: value }))
              return { snapshot }
            },
            invokeAction: async () => ({ snapshot })
          }}
          snapshot={snapshot}
          isWorking={false}
          agent={agent}
          careDial={{
            choice,
            here: true,
            choose: (next, to) => setChoice(to && careChoice(next, to))
          }}
          defaultOpen={!closed}
        />
      </div>
    </div>
  )
}

const pressed = (): string | undefined =>
  document.querySelector('[data-care-step][aria-pressed="true"]')?.getAttribute('data-care-step') ??
  undefined

export const balanced = defineFixture({
  width: 460,
  render: () => <DialFrame step="balanced" />
})

export const ownChoice = defineFixture({ width: 460, render: () => <DialFrame step={null} /> })

export const narrow = defineFixture({ width: 300, render: () => <DialFrame step="light" /> })

export const modelGone = defineFixture({
  width: 460,
  render: () => (
    <DialFrame step={null} models={MODELS.filter(({ label }) => label !== 'Sonnet 5.6')} />
  )
})

/** Opened by keyboard, turned with the arrow and Enter, then opened again on the new step. */
export const turnedByKeyboard = defineFixture({
  width: 460,
  interact: async () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 250))
    const press = (key: string) =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      )
    await settle()
    if (pressed() !== 'balanced' || !document.activeElement?.hasAttribute('data-care-step')) {
      throw new Error(
        `The focus should start on Balanced, not ${document.activeElement?.outerHTML}`
      )
    }
    press('ArrowDown')
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.click()
    }
    await settle()
    document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.click()
    await settle()
    if (pressed() !== 'thorough') {
      throw new Error(`The dial should be on Thorough, not ${pressed()}`)
    }
  },
  render: () => <DialFrame step="balanced" />
})

export const chooseYourself = defineFixture({
  width: 460,
  interact: async () => {
    await new Promise((resolve) => setTimeout(resolve, 250))
    const rows = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')]
    rows.at(-1)?.click()
    await new Promise((resolve) => setTimeout(resolve, 250))
  },
  render: () => <DialFrame step="balanced" />
})

export const agentWithoutSteps = defineFixture({
  width: 460,
  render: () => (
    <DialFrame step={null} agent="grok" models={[{ value: 'grok-5', label: 'Grok 5' }]} />
  )
})

export const pills = defineFixture({
  width: 460,
  render: () => (
    <div className="[&>*]:min-h-0">
      <DialFrame step="balanced" closed />
      <DialFrame step={null} closed />
      <DialFrame step={null} agent="grok" closed />
    </div>
  )
})
