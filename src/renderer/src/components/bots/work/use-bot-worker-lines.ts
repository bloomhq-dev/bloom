import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { BotChatTreeRead, BotChatTreeWorker } from '#shared/bots/chat-tree/bot-chat-tree'
import { botWorkerTasks, type BotWorkerTaskOf } from '#shared/bots/work/bot-worker-title'

/** What the worker lines under a bot's chats say, as `AttachedWorktreeCards` takes it. */
export type BotWorkerLines = {
  lineNotes: ReadonlyMap<string, string>
  lineTaskOf: BotWorkerTaskOf
  /** Set once its worker is finished, not only between two turns; `at` only where a time is on record. */
  lineFinishOf: (worktree: Parameters<BotWorkerTaskOf>[0]) => { at: number | undefined } | undefined
}

export function useBotWorkerLines(
  notes: ReadonlyMap<string, BotChatTreeWorker['note']>,
  tasks: BotChatTreeRead['workspaceTasks'],
  lineFinishOf: BotWorkerLines['lineFinishOf'],
  botHostId: string
): BotWorkerLines {
  const t = useTranslate()
  return useMemo(() => {
    const lineNotes = new Map<string, string>()
    for (const [worktreeId, note] of notes) {
      lineNotes.set(
        worktreeId,
        note === 'handed-over'
          ? t('bots.chats.handedOverInline', 'handed over')
          : t('bots.chats.fromClosedChatInline', 'from closed chat')
      )
    }
    return { lineNotes, lineTaskOf: botWorkerTasks(tasks, botHostId), lineFinishOf }
  }, [notes, tasks, lineFinishOf, botHostId, t])
}
