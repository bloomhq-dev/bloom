// Replying to a message in a chat of Studio: the button, the quote above the box and the sent message.
import { useEffect, useRef, useState } from 'react'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import {
  readNativeChatReplyTarget,
  resetNativeChatReplyTargetsForTests
} from '@/store/native-chat/replies/native-chat-reply-target'
import { withNativeChatReplyContext } from '@/store/native-chat/replies/native-chat-reply-quote'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatMessageList } from '../../NativeChatMessageList'
import { NativeChatSurface } from '../../NativeChatSurface'
import { useNativeChatSurface } from '../../use-native-chat-surface'
import { NativeChatDock } from '../../pane/dock/NativeChatDock'
import type { NativeChatMessageListHandle } from '../../messages/actions/use-native-chat-reveal-latest'
import { NativeChatComposer } from '../NativeChatComposer'
import { startNativeChatReply } from './native-chat-reply-context'

const SCOPE = 'reply-fixture'
const at = (minute: number): number => new Date(2027, 0, 2, 9, minute).getTime()

const says = (
  id: string,
  role: 'user' | 'assistant',
  text: string,
  minute: number
): NativeChatMessage => ({
  id,
  role,
  timestamp: at(minute),
  source: 'transcript',
  blocks: [{ type: 'text', text }]
})

const PLAN =
  'The export works. Two things are left:\n\n- **Dates** follow the language of the computer\n- Long names are cut off at 40 letters\n\nI would fix the dates first.'

const CONVERSATION: NativeChatMessage[] = [
  says('ask', 'user', 'Does the export of the orders work?', 1),
  says('plan', 'assistant', PLAN, 2),
  says('dates', 'user', 'Yes, do the dates.', 4),
  says('done', 'assistant', 'Done. The export now writes every date as 2027-01-02.', 9)
]

/** A long answer from before a summary of the chat. */
const BEFORE_SUMMARY: NativeChatMessage[] = [
  says(
    'long',
    'assistant',
    Array.from({ length: 30 }, (_, step) => `Step ${step + 1} moves table ${step + 1} over.`).join(
      '\n\n'
    ),
    0
  ),
  {
    ...says('summary', 'assistant', 'Context compacted', 0),
    role: 'system',
    blocks: [{ type: 'text', text: 'Context compacted', presentation: 'compaction' }]
  }
]

function Chat({
  before,
  extra,
  older
}: {
  /** Pages of older history, the nearest first. */
  older?: NativeChatMessage[][]
  before?: NativeChatMessage[]
  extra?: NativeChatMessage[]
}): React.JSX.Element {
  const composerRef = useRef<NativeChatComposerHandle>(null)
  const transcriptRef = useRef<NativeChatMessageListHandle>(null)
  const surface = useNativeChatSurface({
    tabId: SCOPE,
    sessionId: SCOPE,
    isVisible: true,
    isFocusedGroup: true,
    composerRef,
    transcriptRef,
    fileLinkContext: null,
    composerReady: true,
    conversationShown: true,
    menu: { showTerminalPaneActions: false }
  })
  const [pages, setPages] = useState(0)
  const loadedPages = (older ?? []).slice(0, pages).toReversed().flat()
  const [sent, setSent] = useState<NativeChatMessage[]>([])
  useEffect(() => {
    const send = (event: Event): void => {
      const text = event instanceof CustomEvent ? String(event.detail) : ''
      const message = withNativeChatReplyContext(text, readNativeChatReplyTarget(SCOPE), 'Claude')
      setSent((before) => [...before, says(`sent-${before.length}`, 'user', message, 12)])
      document.documentElement.dataset.replyFixtureSent = message
    }
    window.addEventListener('reply-fixture-send', send)
    return () => window.removeEventListener('reply-fixture-send', send)
  }, [])
  return (
    <div className="h-[560px]">
      <NativeChatSurface surface={surface} working={false}>
        <NativeChatMessageList
          ref={transcriptRef}
          session={{
            agent: 'claude',
            sessionId: SCOPE,
            messages: [
              ...loadedPages,
              ...(before ?? []),
              ...CONVERSATION,
              ...(extra ?? []),
              ...sent
            ],
            status: 'ready',
            readPhase: 'ready',
            hasMore: pages < (older?.length ?? 0),
            loadingEarlier: false,
            olderHistoryGeneration: 0,
            loadEarlier: async () => {
              if (pages >= (older?.length ?? 0)) {
                return 'exhausted'
              }
              setPages(pages + 1)
              return 'applied'
            }
          }}
          isWorking={false}
          expandSignal
        />
        <NativeChatDock>
          <NativeChatComposer
            ref={composerRef}
            terminalTabId={SCOPE}
            paneKey={SCOPE}
            draftScopeKey={SCOPE}
            targetPtyId={SCOPE}
            agent="claude"
          />
        </NativeChatDock>
      </NativeChatSurface>
    </div>
  )
}

const frames = async (count: number): Promise<void> => {
  for (let frame = 0; frame < count; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

const row = (frame: HTMLElement, id: string): HTMLElement =>
  frame.querySelector<HTMLElement>(`[data-native-chat-message-id="${id}"]`)!

const reply = async (frame: HTMLElement, id: string): Promise<void> => {
  row(frame, id).querySelector<HTMLElement>('[data-native-chat-reply-action]')!.click()
  await frames(30)
}

const PARTS = [
  'Dates follow the language of the computer',
  'Long names are cut off at 40 letters',
  'I would fix the dates first.'
]

/** As the Reply of a selected part does, one part after the other. */
const pickParts = async (frame: HTMLElement): Promise<void> => {
  // Dev mode runs this twice; a part already there is not added again.
  for (const text of PARTS) {
    startNativeChatReply(row(frame, 'plan'), {
      messageId: 'plan',
      author: 'agent',
      text,
      part: true
    })
  }
  await frames(30)
}

const replySent = says(
  'answer',
  'user',
  withNativeChatReplyContext(
    'Leave those, 40 letters is enough.',
    { quotes: [{ author: 'agent', excerpt: 'Long names are cut off at 40 letters' }] },
    'Claude'
  ),
  12
)

const chat = (
  props: Parameters<typeof Chat>[0] = {},
  interact?: (frame: HTMLElement) => Promise<void>,
  width = 760
): ReturnType<typeof defineFixture> =>
  defineFixture({
    look: 'studio',
    width,
    setup: resetNativeChatReplyTargetsForTests,
    render: () => <Chat {...props} />,
    interact
  })

/** Older rows show their buttons under the pointer or with the keyboard; this is the keyboard. */
const focusReply = async (frame: HTMLElement, id: string): Promise<void> => {
  const options: FocusOptions & { focusVisible: boolean } = { focusVisible: true }
  row(frame, id).querySelector<HTMLElement>('[data-native-chat-reply-action]')!.focus(options)
  await frames(30)
}

/** A reply whose original is two pages of older history away, and one whose original is gone. */
const FAR_BACK: NativeChatMessage[] = [
  ...Array.from({ length: 14 }, (_, at) =>
    says(`talk-${at}`, 'assistant', `${PLAN}\n\n${PLAN}`, 3)
  ),
  says(
    'far',
    'user',
    withNativeChatReplyContext(
      'Undo that.',
      { quotes: [{ author: 'agent', excerpt: 'Step 7 moves table 7 over.' }] },
      'Claude'
    ),
    12
  ),
  says(
    'gone',
    'user',
    withNativeChatReplyContext(
      'And this?',
      { quotes: [{ author: 'agent', excerpt: 'Words nobody said.' }] },
      'Claude'
    ),
    13
  )
]

export const newest = chat()
export const older = chat({}, (frame) => focusReply(frame, 'plan'))
export const own = chat({}, (frame) => focusReply(frame, 'dates'))
export const quoted = chat({}, (frame) => reply(frame, 'done'))
export const sent = chat({ extra: [replySent] })
export const summarized = chat({ before: BEFORE_SUMMARY })
export const farBack = chat({
  extra: FAR_BACK,
  older: [[says('between', 'assistant', `${PLAN}\n\n${PLAN}\n\n${PLAN}`, 0)], BEFORE_SUMMARY]
})
export const narrow = chat({}, (frame) => reply(frame, 'done'), 340)
export const parts = chat({}, pickParts)
export const narrowParts = chat({}, pickParts, 340)
export const sentParts = chat({
  extra: [
    says(
      'answer',
      'user',
      withNativeChatReplyContext(
        'The first one now, the second can wait.',
        {
          quotes: PARTS.map((part) => ({ author: 'agent', excerpt: part }))
        },
        'Claude'
      ),
      12
    )
  ]
})
