import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { botHostTarget } from '@/lib/bot-hosts'
import { revealWorkerPane } from '@/lib/open-orchestration-worker'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { Bot } from '#shared/bot-types'
import type { BusyWorker } from '#shared/bots/work/busy-workers'
import {
  parseExecutionHostId,
  parseRoutableExecutionHostId
} from '#shared/execution-host/execution-host'
import { openBotFromSidebar } from '../../sidebar/rows/open-bot-row'

const nothing = (): void => {}

export function openBusyWorker(bot: Bot, { paneKey, worktreeId, hostId }: BusyWorker): void {
  const sessionId = paneKey ? chatPaneKeySessionId(paneKey) : null
  if (sessionId && sessionId === bot.chatSessionId) {
    openBotFromSidebar(bot, nothing)
  } else if (sessionId && parseRoutableExecutionHostId(hostId)) {
    void activateAiVaultStructuredSession(
      { structuredSession: { workspaceId: worktreeId, sessionId } },
      undefined,
      botHostTarget(hostId)
    )
  } else {
    const host = parseExecutionHostId(hostId)
    void revealWorkerPane(
      worktreeId,
      paneKey ?? null,
      host?.kind === 'runtime' ? host.id : undefined
    )
  }
}
