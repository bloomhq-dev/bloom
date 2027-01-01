// What a member asked the owner in a room, long ago and now: each line is the item as it is, on this
// computer, on a paired server, and where that server can't be reached.
import { createRef } from 'react'
import { defineFixture, type ComponentFixture } from '../../../component-fixtures/component-fixture'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { mascotAvatar } from '#shared/bot-avatar'
import type { Bot } from '#shared/bot-types'
import type { AgentJournalRenderItem } from '#shared/agent-session/journal/agent-session-journal-types'
import type { BotGroupTurn as Turn } from '#shared/bots/groups/bot-group'
import { makeTestBotItem } from '#shared/bots/items/bot-item.test-fixture'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { BotQuestionHostFixture } from '../../native-chat/bot-items/bot-question-host-fixture'
import { NativeChatTranscriptColumn } from '../../native-chat/NativeChatTranscriptColumn'
import { BotGroupTurn } from './BotGroupTurn'
import { BotGroupTranscriptRows } from './bot-group-transcript-rows'

const SERVER: ExecutionHostId = 'runtime:server-two'
const NOW = Date.parse('2027-01-01T10:21:00')
const member: Bot = {
  id: 'dev',
  name: 'SHOP · Keeper of the shop',
  hostId: 'local',
  folder: 'dev',
  folderWorkspaceId: 'fw-dev',
  agent: 'claude',
  avatar: mascotAvatar('F1'),
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'dev-home',
  createdAt: 0,
  updatedAt: 0
}

function listServer(state: 'live' | 'offline'): void {
  setBotHostListing({
    hosts: [
      { hostId: 'local', state: 'live' },
      { hostId: SERVER, state }
    ],
    updateNeeded: []
  })
}

type Asked = { uid: string; prompt: string; id?: string; text?: string }
let runs = 0
let host = new BotQuestionHostFixture(member, NOW)
let asked: Asked[] = []

/** Asks on an item of its own; `old`: as a server writes it that names no question in the note. */
function ask(name: string, prompt: string, old = false): string {
  const uid = `${name}-${runs}`
  host.add(
    makeTestBotItem(asked.length + 3, {
      uid,
      title: prompt,
      owner: { botId: 'dev', name: 'SHOP · Keeper of the shop' },
      createdAt: NOW
    })
  )
  const id = host.ask(uid, [
    { prompt, options: [{ label: 'Yes, go ahead' }, { label: 'Not yet' }], recommended: 0 }
  ])
  asked.push({ uid, prompt, ...(old ? {} : { id }) })
  return uid
}

/** Asked in prose, with no question lines. */
function askInProse(name: string, text: string): string {
  const uid = ask(name, text, true)
  host.reset(uid)
  host.write(uid, 'commented', { text })
  host.move(uid, 'needs_you')
  return uid
}

function answer(uid: string, text: string): void {
  host.write(uid, 'commented', { text, answers: host.read(uid).waitingAsk }, 'owner')
  host.move(uid, 'working', 'owner', 'answer')
}

function turnOf({ uid, prompt, id }: Asked, index: number): Turn {
  const item = { uid, number: index + 3, title: prompt, status: 'needs_you' as const }
  const body: AgentJournalRenderItem['body'] = {
    kind: 'bot-item-note',
    noteId: `w-${uid}`,
    by: 'bot',
    entries: [
      {
        ...item,
        event: 'commented',
        text: prompt,
        ...(id ? { question: { id, text: prompt } } : {})
      },
      { ...item, event: 'status', from: 'working', to: 'needs_you' }
    ]
  }
  return {
    operationId: `op-${uid}`,
    botId: 'dev',
    botName: 'SHOP · Keeper of the shop',
    avatar: mascotAvatar('F1'),
    agent: 'claude',
    sessionId: 'dev-room',
    reply: null,
    outcome: 'success',
    durationMs: 42_000,
    frozenItems: [{ itemId: `note-${uid}`, revision: 1, body, sequence: index, observedAt: NOW }]
  }
}

function Room({ hostId }: { hostId: ExecutionHostId }): React.JSX.Element {
  return (
    <div data-native-chat-root className="p-4">
      <NativeChatTranscriptColumn className="space-y-6 py-6">
        {asked.map((each, index) => (
          <BotGroupTurn
            key={each.uid}
            hostId={hostId}
            groupId="room"
            turn={turnOf(each, index)}
            files={null}
            roomLinks={{ onLinkClick: undefined, request: () => {}, rootRef: createRef() }}
            roomRows={new BotGroupTranscriptRows()}
            tabId="room-tab"
            isVisible
            onStop={() => {}}
            onReply={() => {}}
            scrollMessageToTop={() => {}}
          />
        ))}
      </NativeChatTranscriptColumn>
    </div>
  )
}

const settle = (ms = 700): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function expectStates(frame: HTMLElement, states: string[]): void {
  const shown = [...frame.querySelectorAll('[data-bot-question-state]')].map((row) =>
    row.getAttribute('data-bot-question-state')
  )
  if (shown.join() !== states.join()) {
    throw new Error(`Shows ${shown.join()}, not ${states.join()}.`)
  }
}

function room(
  hostId: ExecutionHostId,
  add: () => void,
  interact: (frame: HTMLElement) => Promise<void>
): ComponentFixture {
  return {
    width: 720,
    look: 'studio',
    setup: () => {
      runs += 1
      asked = []
      host = new BotQuestionHostFixture(member, NOW, hostId)
      add()
      listServer('live')
      host.install()
      publishBots([member], { threadReplies: false, webhooks: undefined }, hostId)
    },
    render: () => <Room hostId={hostId} />,
    interact
  }
}

function everyState(old: boolean): void {
  answer(ask('tests', 'Shall I add these tests to the branch?', old), 'Yes, go ahead')
  const replaced = ask('pages', 'Shall I rename the pages?', old)
  host.ask(replaced, [{ prompt: 'Rename only the Home page?', options: [] }])
  const moved = ask('docs', 'Shall I also update the docs?', old)
  host.move(moved, 'done')
  ask('pull', 'Shall I open this pull request?', old)
}
const STATES = ['closed', 'closed', 'closed', 'open']

export const here = defineFixture(
  room(
    'local',
    () => everyState(false),
    async (frame) => {
      await settle()
      expectStates(frame, STATES)
    }
  )
)

export const onServer = defineFixture(
  room(
    SERVER,
    () => everyState(false),
    async (frame) => {
      await settle()
      expectStates(frame, STATES)
    }
  )
)

/** The note names no question: its words find it. */
export const onOlderServer = defineFixture(
  room(
    SERVER,
    () => {
      everyState(true)
      answer(askInProse('prose', 'May I delete the old branch? It is merged.'), 'Yes, delete it.')
      askInProse('prose-open', 'Which name do you want for the release?')
    },
    async (frame) => {
      await settle()
      expectStates(frame, [...STATES, 'closed', 'open'])
    }
  )
)

/** Answered on the phone while the line is on the screen. */
export const answeredElsewhere = defineFixture(
  room(
    SERVER,
    () => void ask('pull', 'Shall I open this pull request?'),
    async (frame) => {
      await settle()
      expectStates(frame, ['open'])
      answer(asked[0]!.uid, 'Yes, go ahead')
      host.tell()
      await settle(1200)
      expectStates(frame, ['closed'])
    }
  )
)

/** Never read, as the server is off: the line of then. */
export const serverOff = defineFixture(
  room(
    SERVER,
    () => {
      everyState(false)
      host.away = true
    },
    async (frame) => {
      listServer('offline')
      await settle()
      expectStates(frame, ['unknown', 'unknown', 'unknown', 'unknown'])
    }
  )
)

/** Went off with an open question on the screen: it takes no answer and claims nothing. */
export const serverWentOff = defineFixture(
  room(
    SERVER,
    () => everyState(false),
    async (frame) => {
      await settle()
      listServer('offline')
      await settle()
      if (frame.innerText.includes('Needs you')) {
        throw new Error('Still says Needs you.')
      }
    }
  )
)

/** Handed to another bot since: asked of its computer, it still says how it ended. */
export const movedToAnotherBot = defineFixture(
  room(
    'local',
    () => {
      const uid = ask('tests', 'Shall I add these tests to the branch?')
      answer(uid, 'Yes, go ahead')
      host.hand(uid, { botId: 'qa', name: 'QA' })
    },
    async (frame) => {
      publishBots([member, { ...member, id: 'qa', name: 'QA' }])
      await settle()
      expectStates(frame, ['closed'])
      if (!frame.innerText.includes('Yes, go ahead')) {
        throw new Error('The answer is not shown.')
      }
    }
  )
)

/** Nothing read of a turn from days ago: it is not starting. */
export const oldTurnUnread = defineFixture({
  width: 720,
  look: 'studio',
  render: () => (
    <div data-native-chat-root className="space-y-4 p-4">
      {[NOW - 86_400_000, Date.now()].map((postedAt) => (
        <BotGroupTurn
          key={postedAt}
          hostId="local"
          groupId="room"
          postedAt={postedAt}
          turn={{
            operationId: `op-${postedAt}`,
            botId: 'dev',
            botName: 'SHOP · Keeper of the shop',
            avatar: mascotAvatar('F1'),
            agent: 'claude',
            sessionId: 'dev-room'
          }}
          files={null}
          roomLinks={{ onLinkClick: undefined, request: () => {}, rootRef: createRef() }}
          roomRows={new BotGroupTranscriptRows()}
          tabId="room-tab"
          isVisible
          onStop={() => {}}
          onReply={() => {}}
          scrollMessageToTop={() => {}}
        />
      ))}
    </div>
  )
})
