import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { createCompatibleRuntimeStatusResponse } from '@/runtime/rpc/testing/runtime-compatibility-test-fixture'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { mascotAvatar, type BotMascotId } from '#shared/bot-avatar'
import type { Bot } from '#shared/bot-types'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import type { MainBotChoices } from '#shared/bots/sidebar/bot-sidebar-main-bots'
import { DEFAULT_BOT_SIDEBAR_VIEW } from '#shared/bots/sidebar/bot-sidebar-view'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { stubBots, stubServerBots } from '../../../../component-fixtures/fixture-bots'
import { ConfirmationDialogProvider } from '../../../dismiss/confirmation/confirmation-dialog'
import { SidebarBotsSection } from '../SidebarBotsSection'

const NOW = Date.now()
const ONE: ExecutionHostId = 'runtime:server-1'
const TWO: ExecutionHostId = 'runtime:server-2'

const bot = (id: string, name: string, mascot: BotMascotId, order: number): Bot =>
  makeTestBot({
    id,
    name,
    avatar: mascotAvatar(mascot),
    folderWorkspaceId: `fw-${id}`,
    chatSessionId: `chat-${id}`,
    sidebarOrder: order
  })
const here = [bot('notes', 'Notes', 'H1', 0)]
const one = [
  bot('coder', 'Coder', 'K2', 1),
  bot('tester', 'Tester', 'B1', 2),
  bot('writer', 'Writer', 'F1', 3),
  bot('ops', 'Server care', 'D1', 4)
]
const two = [bot('shop', 'Shop', 'M1', 5), bot('mail', 'Mail', 'H1', 6)]
const groupOf = (id: string, name: string, members: Bot[], text: string): BotGroup => ({
  id,
  name,
  revision: 1,
  members: members.map((member) => ({ botId: member.id, sessionId: `room-${member.id}` })),
  folderWorkspaceId: `fw-${id}`,
  latest: { authorName: members[0]?.name ?? '', text, at: NOW - 12 * 60_000 },
  hostId: 'local',
  folder: id,
  replyMode: { kind: 'mentions' },
  createdAt: 1
})
const dev = groupOf('dev', 'Development', one.slice(0, 3), 'The build is ready to look at')
const sales = groupOf('sales', 'Sales', two, 'Three orders went out today')

const status = (id: string, state: AgentStatusEntry['state']): AgentStatusEntry => ({
  paneKey: chatPaneKey(`chat-${id}`),
  worktreeId: folderWorkspaceKey(`fw-${id}`),
  agentType: 'claude',
  prompt: '',
  state,
  updatedAt: NOW - 60_000,
  stateStartedAt: NOW - 60_000,
  stateHistory: [],
  lastAssistantMessage: 'Which of the two should it be?'
})

const environment = (id: string) => ({
  id,
  name: id,
  createdAt: 1,
  updatedAt: 1,
  lastUsedAt: null,
  runtimeId: null,
  endpoints: [],
  preferredEndpointId: id
})
const home = (owner: { folderWorkspaceId: string; name: string }, hostId: ExecutionHostId) =>
  makeFolderWorkspace({
    id: owner.folderWorkspaceId,
    projectGroupId: 'bots',
    name: owner.name,
    folderPath: `/home/me/.orca/bots/${owner.folderWorkspaceId}`,
    executionHostId: hostId,
    isUnread: owner.name === 'Writer'
  })

const job = (id: string, title: string, minutes: number, agentType: string): AgentStatusEntry => ({
  ...status('tester', 'working'),
  paneKey: chatPaneKey(`job-${id}`),
  worktreeId: `repo-1::/home/me/work/${id}`,
  mirroredFromHostId: ONE,
  agentType,
  model: 'claude-opus-5-6',
  stateStartedAt: NOW - minutes * 60_000,
  orchestration: {
    taskId: id,
    dispatchId: id,
    dispatchStatus: 'dispatched',
    taskTitle: title,
    parentPaneKey: chatPaneKey('chat-tester')
  }
})
const JOBS = [
  job('streets', 'Baskets for tea', 12, 'claude'),
  job('review', 'Review before the launch of every world', 125, 'claude'),
  job('found', 'Found by search engines', 130, 'opencode')
]

const scene = (
  mainBots: MainBotChoices,
  waits: boolean,
  interact?: (frame: HTMLElement) => void,
  openBehindBots: string[] = []
) =>
  defineFixture({
    width: interact ? 640 : 280,
    look: 'studio',
    interact,
    store: {
      botSidebarView: {
        ...DEFAULT_BOT_SIDEBAR_VIEW,
        mainBots,
        openMainBots: openBehindBots.length > 0 ? [ONE] : [],
        openBehindBots
      },
      runtimeEnvironments: [environment('server-1'), environment('server-2')],
      runtimeStatusByEnvironmentId: new Map(
        ['server-1', 'server-2'].map((id) => [
          id,
          { status: createCompatibleRuntimeStatusResponse(id).result, checkedAt: 1 }
        ])
      ),
      folderWorkspaces: [
        ...here.map((each) => home(each, 'local')),
        ...[...one, dev].map((each) => home(each, ONE)),
        ...[...two, sales].map((each) => home(each, TWO))
      ],
      agentStatusByPaneKey: acceptedAgentStatuses(
        [
          status('tester', 'working'),
          ...(openBehindBots.length > 0 ? JOBS : []),
          ...(waits ? [status('coder', 'waiting'), status('ops', 'waiting')] : [])
        ].map((entry) => [entry.paneKey, entry])
      )
    },
    setup: () => {
      setBotHostListing({
        hosts: [
          { hostId: 'local', state: 'live' },
          { hostId: ONE, state: 'live' },
          { hostId: TWO, state: 'live' }
        ],
        updateNeeded: []
      })
      const answer = { threadReplies: false, webhooks: undefined }
      stubBots(here)
      publishBots(one, answer, ONE)
      publishBots(two, answer, TWO)
      stubServerBots(
        { 'server-1': one, 'server-2': two },
        {},
        {},
        { 'server-1': [dev], 'server-2': [sales] }
      )
      publishBotGroups([dev], ONE)
      publishBotGroups([sales], TWO)
    },
    render: () => (
      <ConfirmationDialogProvider>
        <div className="flex min-h-96 w-[280px] flex-col bg-worktree-sidebar py-2 text-worktree-sidebar-foreground">
          <SidebarBotsSection onOpenBot={() => {}} />
        </div>
      </ConfirmationDialogProvider>
    )
  })

const rowOf = (frame: HTMLElement, name: string): Element | null =>
  [...frame.querySelectorAll('[data-worktree-card-surface]')].find((row) =>
    row.textContent?.includes(name)
  ) ?? null

const ALL = { [ONE]: 'all', [TWO]: 'all' }
/** Every bot of both servers. */
export const everyBot = scene(ALL, true)
/** Without a choice: the group of each server. */
export const quiet = scene({}, false)
export const waiting = scene({}, true)
/** Its busy workers, one level under a bot that stands under its server's row. */
export const openBehind = scene({}, false, undefined, [`${ONE}/tester`])
/** A bot as the main one. */
export const picked = scene({ [ONE]: `${ONE}/ops` }, true)
export const card = scene({}, true, (frame) => {
  const trigger = rowOf(frame, 'Development')?.querySelector('[data-slot="hover-card-trigger"]')
  trigger?.dispatchEvent(
    new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', clientX: 120 })
  )
})
