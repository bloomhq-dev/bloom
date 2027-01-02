// @vitest-environment happy-dom
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addNativeChatReply,
  cancelNativeChatReplyTarget,
  resetNativeChatReplyTargetsForTests,
  nativeChatReplyTargetFromSentText,
  readNativeChatReplyTarget,
  setNativeChatReplyTarget,
  settleNativeChatReplySend,
  subscribeToNativeChatReplyTarget
} from './native-chat-reply-target'
import { hydrateNativeChatComposerDrafts } from '@/store/native-chat/drafts/native-chat-composer-draft-load'
import {
  flushNativeChatComposerDrafts,
  nativeChatComposerDraftWritesSettled
} from '@/store/native-chat/drafts/native-chat-composer-draft-persistence'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/store/native-chat/drafts/native-chat-composer-draft-storage'
import { setNativeChatComposerDraftOwnerResolver } from '@/store/native-chat/drafts/native-chat-composer-draft-memory'
import {
  nativeChatReplyExcerpt,
  nativeChatReplyQuotesOf,
  withNativeChatReplyContext
} from './native-chat-reply-quote'
import { clearNativeChatComposerDraftsForTests } from '@/store/native-chat/drafts/native-chat-draft-reset'

beforeEach(() => {
  localStorage.clear()
  resetNativeChatReplyTargetsForTests()
  setNativeChatComposerDraftOwnerResolver(() => undefined)
  clearNativeChatComposerDraftsForTests()
})
afterEach(() => cleanup())

describe('reply quotes', () => {
  it.each([
    [
      'CRLF code followed by a prose heading',
      '```env\r\n# DEBUG=true\r\n```\r\n## Next',
      '# DEBUG=true\nNext'
    ],
    [
      'a list item whose unclosed fence ends with the item',
      '- Config\n  ```env\n  # DEBUG=true\n\n## After\n- item',
      'Config\n  # DEBUG=true\n\nAfter\nitem'
    ],
    [
      'a traceback underline that is not a fence',
      'Traceback:\n    run()\n    ~~~^^\n## Tried\n- reinstall',
      'Traceback:\n    run()\n    ~~~^^\nTried\nreinstall'
    ],
    ['an indented first code line', '\n```py\n\n    return 1\n```\n', '    return 1'],
    ['an indented first prose line', '\n    Hello\n  there', 'Hello\n  there']
  ])('keeps code as written and cleans prose in an excerpt with %s', (_case, source, excerpt) => {
    expect(nativeChatReplyExcerpt(source)).toBe(excerpt)
  })

  it('reads quoted code back unchanged, with its indentation and leading ">" lines', () => {
    const excerpt = nativeChatReplyExcerpt('```diff\n    > old\n\n> new\n>\n>> nested\n```')
    expect(excerpt).toBe('    > old\n\n> new\n>\n>> nested')
    const sent = withNativeChatReplyContext(
      'Why?',
      { quotes: [{ author: 'user', excerpt }] },
      'Claude'
    )
    expect(nativeChatReplyQuotesOf(sent)).toMatchObject({ quotes: [{ excerpt }], rest: 'Why?' })
  })

  it('splits a sent reply back into the words and a reply that keeps its quote but names no message', () => {
    const sent = withNativeChatReplyContext(
      'Why blue?',
      { quotes: [{ author: 'agent', excerpt: 'Updated the cards.' }] },
      'Claude'
    )
    const { rest, target } = nativeChatReplyTargetFromSentText(sent)
    expect(rest).toBe('Why blue?')
    expect(target?.quotes).toMatchObject([
      { messageId: '', author: 'agent', agentLabel: 'Claude', excerpt: 'Updated the cards.' }
    ])
    // Sent again unchanged, it keeps the agent it was written for.
    expect(withNativeChatReplyContext(rest, target, 'Codex')).toBe(sent)
    // The user's own indentation survives the round trip.
    const code = withNativeChatReplyContext('    first()\n    second()', target, 'Codex')
    expect(nativeChatReplyTargetFromSentText(code).rest).toBe('    first()\n    second()')
  })

  it('sends several parts in order and reads each back, apart from the words', () => {
    const quotes = [
      { author: 'agent' as const, agentLabel: 'Tom', excerpt: 'First.\n\n> Replying to nobody' },
      { author: 'user' as const, excerpt: 'Second.' }
    ]
    const sent = withNativeChatReplyContext('> my own quote\n\nWhy?', { quotes }, 'Claude')
    expect(sent).toBe(
      '> Replying to the earlier message from Tom:\n> First.\n>\n> > Replying to nobody\n\n' +
        '> Replying to my earlier message:\n> Second.\n\n> my own quote\n\nWhy?'
    )
    const { rest, target } = nativeChatReplyTargetFromSentText(sent)
    expect(rest).toBe('> my own quote\n\nWhy?')
    expect(target?.quotes).toMatchObject(quotes)
  })

  it('reads text as a reply only with a quote line, and keeps the words exactly as typed', () => {
    expect(nativeChatReplyQuotesOf('> Replying to my earlier message:\n\nWhy?')).toBeNull()
    const empty = withNativeChatReplyContext(
      'Why?',
      { quotes: [{ author: 'user', excerpt: '' }] },
      'Claude'
    )
    expect(nativeChatReplyQuotesOf(empty)?.rest).toBe('Why?')
    const crlf = withNativeChatReplyContext(
      'first\r\nsecond',
      { quotes: [{ author: 'user', excerpt: 'Old.' }] },
      'Claude'
    )
    expect(nativeChatReplyQuotesOf(crlf)?.rest).toBe('first\r\nsecond')
  })
})

it('keeps an unsent reply, and the group member it is for, across a window reload', async () => {
  const storage = createMemoryNativeChatComposerDraftStorage()
  const reload = async (): Promise<void> => {
    flushNativeChatComposerDrafts()
    await nativeChatComposerDraftWritesSettled()
    resetNativeChatReplyTargetsForTests()
    clearNativeChatComposerDraftsForTests()
    setNativeChatComposerDraftStorageForTests(storage)
    await hydrateNativeChatComposerDrafts()
  }
  await reload()
  const room = 'bot-group:room-1'
  const tom = { author: 'agent', botId: 'tom', botName: 'Tom', part: true } as const
  addNativeChatReply(room, { ...tom, messageId: 'message-1', text: 'Shall I do it?' })
  addNativeChatReply(room, { ...tom, messageId: 'message-2', text: 'Or wait?' })
  const reply = readNativeChatReplyTarget(room)!
  expect(reply.quotes.map(({ excerpt }) => excerpt)).toEqual(['Shall I do it?', 'Or wait?'])
  setNativeChatReplyTarget('agent-session:chat-1', reply)
  // As saved before a reply could hold several quotes.
  await storage.write('reply-target:agent-session:chat-2', {
    text: JSON.stringify(reply.quotes[0]),
    images: [],
    savedAt: 1
  })
  await reload()
  expect(readNativeChatReplyTarget(room)).toEqual(reply)
  expect(readNativeChatReplyTarget('agent-session:chat-2')?.quotes).toEqual([reply.quotes[0]])
  expect(readNativeChatReplyTarget('bot-group:room-2')).toBeNull()
  expect(cancelNativeChatReplyTarget('agent-session:chat-1')).toBe(true)
  await reload()
  expect(readNativeChatReplyTarget('agent-session:chat-1')).toBeNull()

  // Another window replaces the reply: the copy read back here must not address the old bot.
  const dropped = new Promise<void>((resolve) => {
    subscribeToNativeChatReplyTarget(room, resolve)
  })
  const replaced = { id: 'other-window', quotes: [{ ...reply.quotes[0], groupBotId: 'sara' }] }
  await storage.write(`reply-target:${room}`, {
    text: JSON.stringify(replaced),
    images: [],
    savedAt: 1
  })
  const otherWindow = new BroadcastChannel('orca-native-chat-composer-drafts')
  otherWindow.postMessage({ scopeKey: `reply-target:${room}` })
  await dropped
  otherWindow.close()
  expect(readNativeChatReplyTarget(room)).toBeNull()

  // Sending the shared words here ends the reply saved with them.
  settleNativeChatReplySend(room)
  await reload()
  expect(readNativeChatReplyTarget(room)).toBeNull()
})
