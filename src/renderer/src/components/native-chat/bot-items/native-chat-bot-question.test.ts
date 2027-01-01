// Guards the owner's answer: a question that was answered, replaced or closed must not take one again in
// the chat, and one whose answer never reached the host must stay open.
import { describe, expect, it } from 'vitest'
import { makeTestBotItem } from '#shared/bots/items/bot-item.test-fixture'
import { botItemQuestionShape } from '#shared/bots/items/bot-item-ask'
import type { BotItemEvent } from '#shared/bots/items/bot-items'
import type { BotItemPendingComment } from '#shared/bots/items/bot-item-pending-comments'
import { nativeChatBotPlainQuestion, nativeChatBotQuestion } from './native-chat-bot-question'

const asker = { kind: 'bot' as const, botId: 'bot-a', chatId: 'chat-home' }
const owner = { kind: 'owner' as const }
const event = (
  id: string,
  kind: BotItemEvent['kind'],
  actor: BotItemEvent['actor'],
  data: Record<string, unknown>
): BotItemEvent => ({ id, kind, actor, data, at: 0 })
const askData = (prompt: string) => ({
  text: prompt,
  ask: { questions: [{ prompt, options: [{ label: 'A' }, { label: 'B' }] }] }
})
const ask = event('e1', 'commented', asker, askData('A or B?'))
const asks = event('e2', 'status', asker, { from: 'working', to: 'needs_you' })
const answer = event('e3', 'commented', owner, { text: 'A', answers: 'e1' })
const answered = event('e4', 'status', owner, { from: 'needs_you', to: 'working', cause: 'answer' })
const waiting = makeTestBotItem(1, { status: 'needs_you', waitingAsk: 'e1' })
const working = makeTestBotItem(1, { status: 'working' })

function sending(failed: boolean): BotItemPendingComment {
  return {
    event: { ...answer, id: 'pending:1', data: { text: 'A' } },
    paths: [],
    after: 2,
    eventId: null,
    requestId: 'r1',
    questionId: 'e1',
    plain: false,
    intent: { askId: 'e1', shape: botItemQuestionShape(ask.data), answers: ['A'] },
    failed
  }
}

describe('nativeChatBotQuestion', () => {
  it('closes as soon as an answer is on its way, and reopens when it failed', () => {
    const read = (pending: BotItemPendingComment[]) =>
      nativeChatBotQuestion(waiting, [ask, asks], 'e1', pending, 0)
    expect(read([])).toMatchObject({ state: 'open' })
    expect(read([sending(false)])).toMatchObject({ state: 'closed', answer: 'A' })
    expect(read([sending(true)])).toMatchObject({ state: 'open' })
  })

  it('takes no answer to a question a newer one replaced', () => {
    const newer = event('e3', 'commented', asker, askData('B or C?'))
    const item = makeTestBotItem(1, { status: 'needs_you', waitingAsk: 'e3' })
    expect(nativeChatBotQuestion(item, [ask, asks, newer], 'e1', [], 0)).toEqual({
      state: 'closed',
      answer: null,
      replaced: true,
      reply: null
    })
    expect(nativeChatBotQuestion(item, [ask, asks, newer], 'e3', [], 0)).toMatchObject({
      state: 'open'
    })
  })

  it('claims no answer when the agent moved on by itself', () => {
    const moved = event('e3', 'status', asker, { from: 'needs_you', to: 'working' })
    const said = event('e4', 'commented', asker, { text: 'You chose A in the chat.' })
    expect(nativeChatBotQuestion(working, [ask, asks, moved, said], 'e1', [], 0)).toEqual({
      state: 'closed',
      answer: null,
      replaced: false,
      reply: 'You chose A in the chat.'
    })
  })

  it('shows the newest reply after the answer, up to the next question', () => {
    const events = [
      ask,
      asks,
      answer,
      answered,
      event('e5', 'commented', asker, { text: 'Building A.' }),
      event('e6', 'commented', asker, { text: 'A is **ready**.' }),
      event('e7', 'commented', asker, askData('Ship it?')),
      event('e8', 'commented', asker, { text: 'About shipping.' })
    ]
    expect(nativeChatBotQuestion(working, events, 'e1', [], 0)).toEqual({
      state: 'closed',
      answer: 'A',
      replaced: false,
      reply: 'A is ready.'
    })
  })
})

// An older server's note names no question, and one in prose has no lines to pair an answer with.
describe('nativeChatBotPlainQuestion', () => {
  const asked = { uid: 'item-1', question: 'Delete the branch?' }
  const plain = event('e1', 'commented', asker, { text: asked.question })
  const moved = event('e4', 'status', asker, { from: 'needs_you', to: 'working' })
  const late = event('e5', 'commented', owner, { text: 'Use another name.' })

  it('takes as its answer only what the owner said before the item moved on', () => {
    expect(
      nativeChatBotPlainQuestion(
        working,
        [plain, asks, event('e3', 'commented', owner, { text: 'Yes' }), moved, late],
        asked,
        'e1',
        0
      )
    ).toMatchObject({ state: 'closed', answer: 'Yes' })
    expect(
      nativeChatBotPlainQuestion(working, [plain, asks, moved, late], asked, 'e1', 0)
    ).toMatchObject({ state: 'closed', answer: null })
  })

  it('stays closed when its item asks something else', () => {
    const other = { eventId: 'e7', text: 'Which name?' }
    const item = makeTestBotItem(1, { status: 'needs_you', question: other })
    expect(nativeChatBotPlainQuestion(item, [plain], asked, 'e1', 0).state).toBe('closed')
    const same = makeTestBotItem(1, {
      status: 'needs_you',
      question: { eventId: 'e1', text: asked.question }
    })
    expect(nativeChatBotPlainQuestion(same, [plain], asked, 'e1', 0).state).toBe('open')
  })
})
