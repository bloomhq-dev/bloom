// Replying in a room with several bots: quotes of two bots above the box, and a sent message whose quotes go to their originals.
import { mascotAvatar, type BotMascotId } from '#shared/bot-avatar'
import type { Bot } from '#shared/bot-types'
import type { BotGroup, BotGroupMessage } from '#shared/bots/groups/bot-group'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { resetNativeChatReplyTargetsForTests } from '@/store/native-chat/replies/native-chat-reply-target'
import { withNativeChatReplyContext } from '@/store/native-chat/replies/native-chat-reply-quote'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { stubBots } from '../../../component-fixtures/fixture-bots'
import { BotGroupChat } from './BotGroupChat'

const ROOM = 'reply-room'
const at = (minute: number): number => new Date(2027, 0, 2, 9, minute).getTime()

const bot = (id: string, name: string, mascot: BotMascotId): Bot => ({
  id,
  name,
  hostId: 'local',
  folder: id,
  folderWorkspaceId: `fw-${id}`,
  agent: 'claude',
  avatar: mascotAvatar(mascot),
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: null,
  createdAt: 1,
  updatedAt: 1
})
const TOM = bot('tom', 'Tom', 'K2')
const SARA = bot('sara', 'Sara', 'H1')

const GROUP: BotGroup = {
  id: ROOM,
  name: 'Shop',
  hostId: 'local',
  revision: 1,
  folder: 'group-shop',
  folderWorkspaceId: 'fw-shop',
  createdAt: 1,
  members: [
    { botId: 'tom', sessionId: 'room-tom' },
    { botId: 'sara', sessionId: 'room-sara' }
  ],
  replyMode: { kind: 'mentions' }
}

const post = (
  sequence: number,
  text: string,
  answers: { bot: Bot; reply: string }[] = []
): BotGroupMessage => ({
  id: `post-${sequence}`,
  groupId: ROOM,
  sequence,
  author: { kind: 'owner' },
  text,
  createdAt: at(sequence),
  turns: answers.map(({ bot: { id, name, avatar }, reply }) => ({
    operationId: `turn-${sequence}-${id}`,
    botId: id,
    botName: name,
    avatar,
    agent: 'claude',
    sessionId: `room-${id}`,
    reply,
    outcome: 'success',
    durationMs: 20_000
  }))
})

const EARLIER = [
  post(1, '@Tom which orders are still open?', [
    {
      bot: TOM,
      reply: 'Eleven orders are open.\n\n- Seven wait for stock\n- Four wait for payment'
    }
  ])
]

const RECENT = [
  post(2, '@Sara and how is the mail to those customers?', [
    { bot: SARA, reply: 'The draft is ready.\n\n- It names the new date\n- It offers to cancel' }
  ]),
  ...Array.from({ length: 6 }, (_, step) =>
    post(3 + step, `@Tom check warehouse ${step + 1}`, [
      {
        bot: TOM,
        reply: `Warehouse ${step + 1} is counted.\n\nEverything is where the list says it is, and the two open boxes went back on their shelf.`
      }
    ])
  )
]

const SENT = post(
  12,
  withNativeChatReplyContext(
    '@Tom @Sara put these together in one mail.',
    {
      quotes: [
        { author: 'agent', agentLabel: 'Tom', excerpt: 'Four wait for payment' },
        { author: 'agent', agentLabel: 'Sara', excerpt: 'It offers to cancel' },
        { author: 'user', excerpt: '@Tom check warehouse 2' },
        { author: 'agent', agentLabel: 'Tom', excerpt: 'Words nobody said.' }
      ]
    },
    'Claude'
  ),
  [{ bot: SARA, reply: 'Done. The mail lists the four orders.' }]
)

const room = (width = 760): ReturnType<typeof defineFixture> =>
  defineFixture({
    look: 'studio',
    width,
    setup: () => {
      resetNativeChatReplyTargetsForTests()
      stubBots([TOM, SARA], undefined, {
        results: { 'bots.groups.list': { groups: [GROUP] } },
        record: ({ method, params }) => {
          if (method === 'bots.groups.send') {
            document.documentElement.dataset.replyFixtureSent = JSON.stringify(params)
          }
        },
        handlers: {
          'bots.groups.read': (params) => {
            const earlier =
              typeof params === 'object' && params !== null && 'beforeSequence' in params
                ? params.beforeSequence !== undefined
                : false
            return {
              group: GROUP,
              messages: earlier ? EARLIER : [...RECENT, SENT],
              hasEarlier: !earlier
            }
          }
        }
      })
      publishBotGroups([GROUP], 'local')
    },
    render: () => (
      <div className="h-[620px]">
        <BotGroupChat roomId={ROOM} tabId={ROOM} isVisible isFocusedGroup />
      </div>
    )
  })

export const sent = room()
export const narrow = room(340)
