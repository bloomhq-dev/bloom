import { defineFixture, type ComponentFixture } from '@/component-fixtures/component-fixture'
import { fixtureServers } from '@/component-fixtures/fixture-servers'
import { stubRunningTokens } from '@/component-fixtures/stub-running-tokens'
import { stubSessionPrompts } from '@/component-fixtures/session-prompt-stubs'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import type { Bot } from '#shared/bot-types'
import { makeTestBotItem } from '#shared/bots/items/bot-item.test-fixture'
import type { BotItem } from '#shared/bots/items/bot-items'
import { BotItemHoverCard } from './BotItemHoverCard'
import type { ItemWorker } from './item-card-workers'

const MINUTE = 60_000
const NOW = Date.now()
const SERVER = 'fixture-server'

const BOT: Bot = {
  id: 'bot-fixture',
  name: 'Bloom Builder',
  hostId: 'local',
  folder: 'builder',
  folderWorkspaceId: 'fw-builder',
  agent: 'claude',
  avatar: null,
  paused: false,
  permissionMode: 'ask',
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  chatSessionId: 'chat-home',
  linear: null,
  github: null,
  createdAt: NOW,
  updatedAt: NOW
}

const worker = (ref: string, title: string, fields: Partial<ItemWorker> = {}): ItemWorker => ({
  kind: 'dispatch',
  ref,
  latest: null,
  title,
  agent: 'claude',
  state: 'working',
  host: null,
  startedAt: NOW - 9 * MINUTE,
  settledAt: null,
  report: null,
  pr: null,
  ...fields
})

const live = (ref: string, words: string): AgentStatusEntry => ({
  paneKey: chatPaneKey(ref),
  worktreeId: ref,
  agentType: 'claude',
  model: 'claude-opus-5-6',
  prompt: '',
  state: 'working',
  turnStartedAt: NOW - 9 * MINUTE,
  updatedAt: NOW,
  stateStartedAt: NOW,
  stateHistory: [],
  lastAssistantMessage: words,
  orchestration: { taskId: ref, dispatchId: ref }
})

const COMMENTS = new Map(
  Object.entries({
    'uid-65':
      'The search page is ready. It can go online once the address of it is filled in; I ask the owner for it today.',
    'uid-79': 'The new film stands on the page, on a phone too.'
  })
)

/** The last comment of each item, as the bot's host reads it. */
function stubComments(): void {
  const { runtime } = window.api
  const fallback = runtime.call
  Reflect.set(window.api, 'runtime', {
    ...runtime,
    call: async (request: Parameters<typeof fallback>[0]) => {
      const { params } = request
      const uid = params && typeof params === 'object' && 'item' in params ? params.item : null
      const text = typeof uid === 'string' ? COMMENTS.get(uid) : undefined
      if (request.method !== 'bots.items.owner.show' || !text) {
        return fallback(request)
      }
      const actor = { kind: 'bot', botId: 'bot-a' }
      const comment = { id: 'e9', kind: 'commented', actor, data: { text }, at: NOW - 22 * MINUTE }
      return { ok: true, result: { events: [comment], hasOlder: false } }
    }
  })
}

function cards(items: readonly BotItem[], entries: readonly AgentStatusEntry[]): ComponentFixture {
  return defineFixture({
    look: 'studio',
    width: 800,
    store: {
      ...fixtureServers([{ id: SERVER, name: 'north-1' }]),
      agentStatusByPaneKey: acceptedAgentStatuses(entries.map((entry) => [entry.paneKey, entry]))
    },
    setup: () => {
      stubSessionPrompts({
        local: {
          kind: 'says',
          text: 'The pictures are right in light. Now I look at the dark ones.'
        },
        asks: {
          kind: 'question',
          question: 'May the old list go?',
          options: ['Yes, remove it', 'Keep it for now']
        }
      })
      stubComments()
      stubRunningTokens({ local: 420_000, second: 380_000 })
    },
    render: () => (
      <div className="grid grid-cols-2 items-start gap-4 bg-background p-4">
        {items.map((item) => (
          <div
            key={item.uid}
            className="w-[360px] rounded-md border border-floating-border bg-floating-surface p-3 text-xs text-popover-foreground"
          >
            <BotItemHoverCard
              bot={BOT}
              item={item}
              question={item.question}
              waitingCard={null}
              wait={item.wait}
              quiet={false}
              now={NOW}
              onOpen={() => {}}
              onClose={() => {}}
            />
          </div>
        ))}
      </div>
    )
  })
}

const finished = (ref: string, title: string): ItemWorker =>
  worker(ref, title, {
    state: 'completed',
    settledAt: NOW - 90 * MINUTE,
    report: { subject: 'The list shows every bot of a server.', body: null }
  })

export const working = cards(
  [
    makeTestBotItem(72, {
      title: 'A search page for the shop, hosted',
      links: [
        finished('step1', 'The facts from both servers'),
        worker('remote', 'Step 2 on both servers', {
          hostEnvironmentId: SERVER,
          host: 'north-1'
        })
      ]
    }),
    makeTestBotItem(71, {
      title: 'The right team for each job, with a cost dial',
      links: [worker('local', 'The dial', { paneKey: chatPaneKey('local') })]
    }),
    makeTestBotItem(73, {
      title: 'Show one main bot per server, the choice in Bot options',
      links: [
        finished('old', 'Look at the present list'),
        worker('early', 'Compare with the servers', { hostEnvironmentId: SERVER }),
        worker('local', 'Test it and bring it into Bloom Dev', { paneKey: chatPaneKey('local') })
      ]
    })
  ],
  [
    live('remote', 'I fix it and run the test again. After that the second server gets it too.'),
    live('local', 'The pictures are right in light.'),
    { ...live('early', 'Both servers have the same list.'), updatedAt: NOW - MINUTE }
  ]
)

/** Each agent and model once; tokens only where every one of them has a figure. */
export const agents = cards(
  [
    makeTestBotItem(90, {
      title: 'The drawing of the shop, in light and on phones',
      links: [
        worker('local', 'The lotus', { paneKey: chatPaneKey('local') }),
        worker('second', 'The pictures', { paneKey: chatPaneKey('second') }),
        worker('deep', 'The words', { paneKey: chatPaneKey('deep') }),
        worker('mute', 'The colours', { paneKey: chatPaneKey('mute') })
      ]
    })
  ],
  [
    live('local', 'I have read the design and the page.'),
    live('second', 'Next I look for every other place that names the way.'),
    {
      ...live('deep', 'Half of it is done.'),
      agentType: 'opencode',
      model: 'routerplus/deepseek-v4.1'
    },
    { ...live('mute', 'The colours are in.'), agentType: 'codex', model: undefined }
  ]
)

export const resting = cards(
  [
    makeTestBotItem(65, {
      title: 'Search, on a site',
      links: [
        finished('a', 'Repairs after the review'),
        finished('b', 'Check the repairs'),
        finished('c', 'The security review')
      ]
    }),
    makeTestBotItem(79, { title: 'The front page: text on the left, and a film', status: 'done' }),
    makeTestBotItem(74, {
      title: 'Update Orca on north-1 and north-2',
      status: 'waiting',
      wait: { text: 'Waits for the release of Friday', at: NOW }
    }),
    makeTestBotItem(80, {
      title: 'Mark where you left off in a chat',
      status: 'planned',
      descriptionSnippet: 'A line in the chat shows where the owner stopped reading.'
    })
  ],
  []
)

export const asking = cards(
  [
    makeTestBotItem(65, {
      title: 'Search, on a site',
      status: 'needs_you',
      links: [finished('a', 'Repairs after the review')],
      question: {
        eventId: 'e2',
        text: 'Where should it run?',
        decisions: [
          {
            question: 'Where should it run?',
            replies: [
              { label: 'On north-1', recommended: true },
              { label: 'On a new server', recommended: false }
            ]
          }
        ]
      }
    }),
    makeTestBotItem(66, {
      title: 'Name the new page',
      status: 'needs_you',
      question: { eventId: 'e3', text: 'What should the page be called?' }
    }),
    makeTestBotItem(67, {
      title: 'One list of bots',
      links: [
        finished('old', 'Look at the present list'),
        worker('asks', 'Remove the old list', { paneKey: chatPaneKey('asks') })
      ]
    })
  ],
  [{ ...live('asks', 'The new list works.'), state: 'waiting' }]
)
