import { describe, expect, it, vi } from 'vitest'
import { careChoice, type CareChoice } from '#shared/care-dial/care-dial'
import type {
  SessionOptionDescriptor,
  SessionOptionValue
} from '#shared/native-chat/input/native-chat-session-options'
import type { ChatContextAnswer } from '#shared/rpc-contract/chat-context/chat-context-rpc-results'
import { chatCareDial } from './chat-care-dial'
import type { OwnSetup, OwnSetups } from './own-setups'

const row = (id: string, currentValue: string, values: string[]): SessionOptionDescriptor => ({
  id,
  label: id,
  category: id === 'model' ? 'model' : 'thought_level',
  transport: 'agent-session',
  settable: true,
  valueSource: 'applied',
  kind: {
    type: 'select',
    currentValue,
    choices: values.map((value) => ({ value, label: value }))
  }
})

/** A Claude chat on Fable, High and a 1M context, all chosen by the person. */
function chat(choice: CareChoice | null, setups: OwnSetups = {}) {
  const kept: Record<string, OwnSetup> = { ...setups }
  const set: [string, SessionOptionValue][] = []
  const answer: ChatContextAnswer = {
    team: {},
    chat: { 'claude-fable-5-2': 1_000_000 },
    running: false,
    started: null
  }
  const contexts = vi.fn()
  const choose = vi.fn()
  const switchTo = vi.fn(async () => true)
  const care = chatCareDial({
    dial: {
      choice,
      choose,
      context: { answer, choose: contexts, refresh: () => {} },
      own: { setups, remember: (agent, setup) => (kept[agent] = setup) }
    },
    agent: 'claude',
    harnessSwitch: {
      activeAgent: 'claude',
      selectedAgent: 'claude',
      pendingSwitch: null,
      switching: false,
      switchTo
    },
    model: row('model', 'claude-fable-5-2', [
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-sonnet-5-6'
    ]),
    options: [row('effort', 'high', ['medium', 'high'])],
    set: ({ id }, value) => set.push([id, value]),
    onOwnPick: () => {}
  })
  return { care, kept, set, contexts, choose, switchTo }
}

const OWN: OwnSetup = { model: 'claude-fable-5-2', effort: 'high', context: 1_000_000 }

describe('chatCareDial', () => {
  it('keeps the own choice a step replaces, with its level and context', () => {
    const { care, kept, set } = chat(null)
    care.side('claude')?.turn('balanced')
    expect(kept).toEqual({ claude: OWN })
    expect(set).toEqual([
      ['model', 'claude-opus-5-6'],
      ['effort', 'medium']
    ])
  })

  it('puts the own choice back whole, as no step', () => {
    const own: OwnSetup = { model: 'claude-opus-5-6', effort: 'high', context: 200_000 }
    const { care, set, contexts, choose } = chat(careChoice('claude', 'light'), { claude: own })
    care.side('claude')?.own?.turn()
    expect(set).toEqual([
      ['model', 'claude-opus-5-6'],
      ['effort', 'high']
    ])
    expect(contexts).toHaveBeenCalledWith('claude-opus-5-6', 200_000)
    expect(choose).toHaveBeenCalledWith('claude', null, undefined)
  })

  it('takes a step of another agent for the next message and leaves this chat as it runs', () => {
    const { care, set, switchTo } = chat(null)
    care.side('codex')?.turn('light')
    expect(switchTo).toHaveBeenCalledWith('codex', { model: 'gpt-6.1-terra', effort: 'medium' })
    expect(set).toEqual([])
    expect(care.side('opencode')).toBeNull()
  })
})
