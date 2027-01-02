// How much context one chat works with. Claude and Codex take a size only when they start, so a
// choice waits for the chat's next start; nothing is restarted for it.
import { join } from 'node:path'
import { baseModelId } from '#shared/agent-session/options/model-catalog/model-id-label'
import type { ChatContextAnswer } from '#shared/rpc-contract/chat-context/chat-context-rpc-results'
import type { ContextsOfChat } from '#shared/team/context-sizes'
import type { TeamSettings } from '#shared/team/team-roles'
import { botHomeRootOf } from '../bots/workspaces/bot-home-chat-name'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { switchesOfChat } from '../opencode/model-launch/opencode-provider-switches'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { ChatContextStore } from './chat-context-store'

const FILE = 'chat-context.json'

const stores = new Map<string, ChatContextStore>()
/** What each running agent was told; one kept over a restart of Bloom is not in here. */
const starts = new Map<string, ContextsOfChat>()

async function openStore(): Promise<ChatContextStore> {
  const file = join(getProfileUserDataPath(), FILE)
  let store = stores.get(file)
  if (!store) {
    store = new ChatContextStore(file)
    stores.set(file, store)
  }
  await store.open()
  return store
}

/** A cleared chat goes on as the same chat. */
function chatKey(sessionId: string): string {
  const host = getStructuredAgentSessionHost()
  return host ? botHomeRootOf(host)(sessionId) : sessionId
}

export async function contextAtStart(
  sessionId: string,
  { teamRoles }: TeamSettings,
  kept: boolean
): Promise<TeamSettings> {
  const chatContext = (await openStore()).read(chatKey(sessionId))
  if (!kept) {
    starts.set(sessionId, { team: teamRoles?.context ?? {}, chat: chatContext })
  }
  return { teamRoles, chatContext }
}

export async function readChatContext(
  sessionId: string,
  { teamRoles }: TeamSettings
): Promise<ChatContextAnswer> {
  const store = await openStore()
  const running = getStructuredAgentSessionHost()?.reads.agentRunning(sessionId) === true
  if (!running) {
    starts.delete(sessionId)
  }
  return {
    team: teamRoles?.context ?? {},
    chat: store.read(chatKey(sessionId)),
    running,
    started: starts.get(sessionId) ?? null,
    elsewhere: switchesOfChat(sessionId)
  }
}

export async function chooseChatContext(
  sessionId: string,
  model: string,
  size: number | null | 'team',
  settings: TeamSettings
): Promise<ChatContextAnswer> {
  const store = await openStore()
  store.write(chatKey(sessionId), baseModelId(model), size)
  return readChatContext(sessionId, settings)
}
