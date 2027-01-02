// The Home tab of a server's group: what waits in any chat of its bots on top, else only what is the group's.
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { publishBotGroups, stampBotGroupHost } from '@/lib/bot-group-catalog-snapshot'
import { createCompatibleRuntimeStatusResponse } from '@/runtime/rpc/testing/runtime-compatibility-test-fixture'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { mascotAvatar, type BotMascotId } from '#shared/bot-avatar'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import type { BotItem } from '#shared/bots/items/bot-items'
import { makeTestBotItem } from '#shared/bots/items/bot-item.test-fixture'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { stubServerBots } from '../../../component-fixtures/fixture-bots'
import { ConfirmationDialogProvider } from '../../dismiss/confirmation/confirmation-dialog'
import { BotGroupItemsPanel } from './BotGroupItemsPanel'

const NOW = Date.now()
const MINUTE = 60_000
const SERVER = 'server-1'
const HOST: ExecutionHostId = `runtime:${SERVER}`

const bot = (id: string, name: string, mascot: BotMascotId) =>
  makeTestBot({
    id,
    name,
    avatar: mascotAvatar(mascot),
    folderWorkspaceId: `fw-${id}`,
    chatSessionId: `chat-${id}`
  })
const bots = [
  bot('coder', 'Coder', 'K2'),
  bot('tester', 'Tester', 'B1'),
  bot('writer', 'Writer', 'F1')
]
const group: BotGroup = {
  id: 'dev',
  name: 'Development',
  revision: 1,
  members: bots.map(({ id }) => ({ botId: id, sessionId: `room-${id}` })),
  folderWorkspaceId: 'fw-dev',
  hostId: 'local',
  folder: 'dev',
  replyMode: { kind: 'mentions' },
  createdAt: 1
}

const item = (number: number, botId: string, title: string, fields: Partial<BotItem>): BotItem =>
  makeTestBotItem(number, {
    title,
    owner: { botId, name: botId },
    chat: { id: `chat-${botId}`, kind: 'home', title: 'Home Chat' },
    lastActivityAt: NOW - number * MINUTE,
    ...fields
  })
const inGroup = (botId: string): Pick<BotItem, 'chat'> => ({
  chat: { id: `room-${botId}`, kind: 'chat', title: 'Development' }
})
const own = [
  item(31, 'tester', 'Check the order page on a phone', {
    status: 'working',
    ...inGroup('tester')
  })
]
const elsewhere = [
  item(25, 'coder', 'Colour of the order button', { status: 'needs_you' }),
  item(12, 'writer', 'Name of the spring sale', {
    status: 'needs_you',
    chat: { id: 'side-writer', kind: 'chat', title: 'Spring sale' }
  }),
  item(8, 'writer', 'Tidy the old pages', { status: 'planned' })
]

function scene({
  items,
  asks = false,
  gone = false
}: {
  items: readonly BotItem[]
  /** A bot also asks in its Home Chat itself. */
  asks?: boolean
  /** The server is out of reach once the list is there. */
  gone?: boolean
}) {
  const listing = (state: 'live' | 'offline') =>
    setBotHostListing({ hosts: [{ hostId: HOST, state }], updateNeeded: [] })
  return defineFixture({
    width: 380,
    look: 'studio',
    store: {
      runtimeEnvironments: [
        {
          id: SERVER,
          name: 'Dev server',
          createdAt: 1,
          updatedAt: 1,
          lastUsedAt: null,
          runtimeId: null,
          endpoints: [],
          preferredEndpointId: SERVER
        }
      ],
      runtimeStatusByEnvironmentId: new Map([
        [SERVER, { status: createCompatibleRuntimeStatusResponse(SERVER).result, checkedAt: 1 }]
      ]),
      folderWorkspaces: [...bots, group].map((each) =>
        makeFolderWorkspace({
          id: each.folderWorkspaceId,
          name: each.name,
          folderPath: `/home/me/.orca/bots/${each.id}`,
          executionHostId: HOST
        })
      ),
      agentStatusByPaneKey: acceptedAgentStatuses(
        asks
          ? [
              [
                chatPaneKey('chat-tester'),
                {
                  paneKey: chatPaneKey('chat-tester'),
                  worktreeId: folderWorkspaceKey('fw-tester'),
                  agentType: 'claude',
                  prompt: '',
                  state: 'waiting',
                  updatedAt: NOW - MINUTE,
                  stateStartedAt: NOW - MINUTE,
                  stateHistory: []
                }
              ]
            ]
          : []
      )
    },
    setup: () => {
      listing('live')
      stubServerBots({ [SERVER]: bots }, {}, {}, { [SERVER]: [group] })
      const { call } = window.api.runtimeEnvironments
      const answers: typeof call = async (request) => {
        if (request.method !== 'bots.items.owner.list') {
          return call(request)
        }
        const asked: {
          botId: string
          needsYouOnly?: boolean
          chatIds?: string[]
        } = JSON.parse(JSON.stringify(request.params))
        const listed = items.filter(
          ({ owner, status, chat }) =>
            owner.botId === asked.botId &&
            (!asked.needsYouOnly || status === 'needs_you') &&
            (!asked.chatIds || asked.chatIds.includes(chat.id))
        )
        return {
          id: 'fixture',
          ok: true,
          result: { items: listed, counts: {}, seenEventId: 'e10' },
          _meta: { runtimeId: SERVER }
        }
      }
      Reflect.set(window.api.runtimeEnvironments, 'call', answers)
      const needsYou = Object.fromEntries(
        bots.map(({ id }) => [
          id,
          items.filter(({ owner, status }) => owner.botId === id && status === 'needs_you').length
        ])
      )
      publishBots(
        bots,
        { threadReplies: false, webhooks: undefined, needsYou, needsYouAt: 1 },
        HOST
      )
      publishBotGroups([group], HOST)
    },
    interact: async (frame) => {
      if (!gone) {
        return
      }
      for (let tries = 0; tries < 40 && !frame.querySelector('[data-bot-item]'); tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      listing('offline')
    },
    render: () => (
      <ConfirmationDialogProvider>
        <div className="flex h-96 w-[348px] flex-col bg-sidebar">
          <BotGroupItemsPanel group={stampBotGroupHost(HOST, group)} />
        </div>
      </ConfirmationDialogProvider>
    )
  })
}

export const waits = scene({ items: [...own, ...elsewhere], asks: true })
/** Nothing waits anywhere, so here it may say so. */
export const quiet = scene({
  items: [
    item(41, 'tester', 'Write down the steps', { status: 'planned', ...inGroup('tester') }),
    item(8, 'writer', 'Tidy the old pages', { status: 'planned' })
  ]
})
export const serverGone = scene({ items: [...own, ...elsewhere], gone: true })
export const serverGoneQuiet = scene({ items: own, gone: true })
