import { defineFixture } from '../../component-fixtures/component-fixture'
import { careChoice, type CareStep } from '#shared/care-dial/care-dial'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { translate } from '@/i18n/i18n'
import { BotAgentLaunchPicker } from '../bots/chats/BotAgentLaunchPicker'
import { FRAME, StartPage } from '../start-page/start-page-fixture-form'
import { careStepChoices } from './care-dial-words'

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function answerDial(step: CareStep): void {
  const call = async ({ method }: { method: string }) =>
    method.startsWith('careDial.')
      ? { ok: true, result: { choice: careChoice('claude', step) } }
      : { ok: false, error: { code: 'runtime_error', message: method } }
  Reflect.set(window.api, 'runtime', { ...window.api.runtime, call })
}

async function openMenu(): Promise<void> {
  await wait(300)
  const trigger = document.querySelector('[data-agent-launch-picker-trigger]')
  trigger?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  await wait(600)
}

const picked = (id: 'model' | 'effort', value: string, label: string): SessionOptionDescriptor => ({
  id,
  category: id === 'model' ? 'model' : 'thought_level',
  label: id,
  transport: 'agent-session',
  settable: true,
  valueSource: 'applied',
  kind: { type: 'select', currentValue: value, choices: [{ value, label }] }
})

const startPage = (effort: 'medium' | 'max') => {
  answerDial('balanced')
  return (
    <StartPage
      page={{
        modelPill: {
          model: 'Opus 5.6',
          options: effort === 'max' ? 'Max' : 'Medium',
          chatModel: picked('model', 'claude-opus-5-6', 'Opus 5.6'),
          effort: picked('effort', effort, effort === 'max' ? 'Max' : 'Medium'),
          care: { agent: 'claude', environmentId: null }
        }
      }}
    />
  )
}

export const startPageStep = defineFixture({
  ...FRAME,
  interact: openMenu,
  render: () => startPage('medium')
})

export const startPageOwnChoice = defineFixture({
  ...FRAME,
  interact: () => wait(900),
  render: () => startPage('max')
})

export const botSettings = defineFixture({
  width: 420,
  interact: openMenu,
  render: () => (
    <div className="bg-background p-4">
      <BotAgentLaunchPicker
        model={{
          state: 'settled',
          rows: [{ kind: 'cli', agent: 'claude', chat: true }],
          detection: {
            detectedIds: ['claude'],
            isLoading: false,
            detectionFailed: false,
            isRefreshing: false,
            needsServerUpdate: false,
            refresh: async () => []
          }
        }}
        choices={['claude']}
        value={{
          agent: 'claude',
          launch: { model: 'claude-opus-5-6', options: { effort: 'medium' } }
        }}
        withPermission={false}
        variant="switcher"
        care={{
          stepName: 'Balanced',
          choices: careStepChoices('claude', 'balanced', translate, () => {})
        }}
        onChange={() => {}}
      />
    </div>
  )
})
