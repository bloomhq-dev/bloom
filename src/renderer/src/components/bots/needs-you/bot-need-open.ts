import { openBotChat, openBotHomeTab } from '@/lib/bot-catalog'
import { reviewAccessRequest } from '@/lib/bot-access-requests'
import { botTarget, type BotOnHost } from '@/lib/bot-hosts'
import type { Bot } from '#shared/bot-types'
import type { BotSessionActivityRow } from '#shared/bots/work/bot-activity-model'
import { openBotAutomation } from '../automations/bot-automation-open'
import { openBotSession } from '../chats/bot-session-open'
import { manageConnectors } from '../connectors/bot-connector-descriptions'
import { botWorkerRowOpener } from '../work/bot-worker-open'
import type { BotNeedView } from './use-bot-now'

/** A worker's terminal or a terminal run asks in its own pane. */
export const paneOpener = (row: BotSessionActivityRow, bot: BotOnHost): (() => void) | null =>
  row.kind === 'worker'
    ? botWorkerRowOpener(row, botTarget(bot))
    : row.kind === 'run'
      ? () => openBotAutomation(bot.hostId, row.automationId, row.runId)
      : null

/** The prompt of a paired server waits in the bot's Home Chat, on whichever host runs it. */
export const openPairedAsk = (bot: Bot): void =>
  void openBotChat(bot).then((sessionId) => openBotSession(bot, sessionId))

/** Opens an ask where it is answered; null when that is out of reach from here. */
export function botNeedOpener(bot: Bot, need: BotNeedView): (() => void) | null {
  switch (need.kind) {
    case 'chat':
      return () => void openBotHomeTab(bot)
    case 'side-chat':
      return () => openBotSession(bot, need.sessionId)
    case 'session': {
      const { row } = need
      const sessionId = row.kind === 'worker' ? null : row.sessionId
      return sessionId ? () => openBotSession(bot, sessionId) : paneOpener(row, bot)
    }
    case 'connector':
      return () => manageConnectors(bot, need.connector.key)
    case 'access':
      return () => reviewAccessRequest(need.request)
    case 'paired-ask':
      return () => openPairedAsk(bot)
  }
}
