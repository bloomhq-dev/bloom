// A bot's chats in the left list with the workspaces their workers made: one model the desktop sidebar
// and the phone's host list both draw, so order, folds, paging and trailing text never diverge.
import { LOCAL_EXECUTION_HOST_ID } from '../../execution-host/execution-host'
import { visibleWithOverflow } from '../../list-overflow'
import {
  botChatTreeWorkerIsWorking,
  CHAT_TREE_CAPS,
  chatFoldCounts,
  type BotChatFold,
  type BotChatTranslate,
  type BotChatTreeChat,
  type BotChatTreeWorker,
  type ChatFoldCounts
} from '../chat-tree/bot-chat-tree'
import {
  botLiveWorkspaceIds,
  botSidebarLineNotes,
  createWorkspaceOriginResolver,
  groupBotWorkspacesByChat,
  chatLinesLimit,
  EMPTY_LINE_LIVE,
  type BotLineLive,
  type BotSidebarLineNote,
  type BotSidebarWorkspaceLike
} from './bot-sidebar-chat-groups'
import { botWorkspaceHostKey } from '../workspaces/bot-workspace-chats'

/** What a chat row's right edge says: a folded chat's live counts, else its time; nothing while it replies. */
export type BotSidebarChatTrailing =
  | { kind: 'summary'; counts: ChatFoldCounts }
  | { kind: 'time'; at: number }

/** A chat's "Show more" for its workers: how many lines its next step adds. */
export type BotSidebarWorkerPaging = { count: number }

export function botSidebarWorkerPagingLabel(
  t: BotChatTranslate,
  paging: BotSidebarWorkerPaging
): string {
  return t('bots.chats.showMoreWorkers', 'Show {{count}} more workers', {
    count: paging.count,
    defaultValue_one: 'Show {{count}} more worker'
  })
}

export type BotSidebarChatView<T> = {
  chat: BotChatTreeChat
  /** It has workspaces under it, so it folds. */
  foldable: boolean
  open: boolean
  trailing: BotSidebarChatTrailing | null
  /** The workspaces shown while open: live first, then the paged rest; the open one always stays. */
  lines: T[]
  paging: BotSidebarWorkerPaging | null
  /** "Show more" steps taken; above 0, "Show fewer" applies. */
  steps: number
  /** What stands behind the count under `lines`; null when nothing does, or the client has no such count. */
  finished: BotSidebarFinishedLines<T> | null
}

/** A chat's finished workers, behind one row that counts them. */
export type BotSidebarFinishedLines<T> = {
  all: T[]
  open: boolean
  /** The ones shown while open. */
  lines: T[]
  paging: BotSidebarWorkerPaging | null
  steps: number
}

/** Puts a chat's finished workers behind a count. */
export type BotSidebarFinishedInput<T> = {
  /** Its worker reported its work done. */
  isDone: (line: T) => boolean
  /** Neither it nor a workspace under it asks, works, failed or was cut off. */
  isCalm: (line: T) => boolean
  /** The finish time on record. */
  doneAt: (line: T) => number | undefined
  /** The owner's filter lets it through; the rest is neither listed nor counted. */
  shows: (line: T) => boolean
  /** Where it stands before the count as long as nothing may move under the pointer; else undefined. */
  placeOf: (line: T) => number | undefined
  isOpen: (chatId: string) => boolean
  stepsOf: (chatId: string) => number
}

type BotSidebarTree<T> = {
  chats: BotSidebarChatView<T>[]
  /** The open workspace when no listed chat has it, or when a folded Home Chat it moved under or a
   *  folded side chat listed only for its live worker (no tab) hides it, so the sidebar still shows
   *  where you are. A worker left out here stays in the Chats tab. */
  stray: T[]
  /** Of a chat's `lines`, the ones its data says that chat started; the rest are only listed there. */
  started: ReadonlySet<T>
  /** Each workspace's note: handed over, or from a closed chat. */
  notes: ReadonlyMap<string, BotSidebarLineNote>
}

/** Whether a bot's chats and workspaces list under its row. Nothing does while its host is down: no
 *  client keeps a down host's chats, so both apps show only the dimmed row, not one a stale list. */
export function botListsUnderRow(row: { folded: boolean; hostDown: boolean }): boolean {
  return !row.folded && !row.hostDown
}

/** A bot's sidebar chats from the host's read: the listed chats, each with its workspaces. */
export function buildBotSidebarTree<T extends BotSidebarWorkspaceLike>(
  input: {
    /** In `orderBotChats` order. */
    chats: readonly BotChatTreeChat[]
    listedChats?: readonly BotChatTreeChat[]
    /** The bot's workspaces in the list's order, hidden ones already left out. */
    workspaces: readonly T[]
    workspaceChats: Readonly<Record<string, string>>
    workspaceChatsByHost?: Readonly<Record<string, string>>
    /** Workspaces of its group rooms, which are only listed under Home Chat. */
    roomWorkspaces?: ReadonlySet<string>
    /** Execution host where this bot runs, so its own workspaces match its `local` Dispatch keys. */
    botHostId?: string
    /** This client's fold per chat id; undefined stays folded, live or not. */
    foldOf: (chatId: string) => BotChatFold | undefined
    /** "Show more" steps taken per chat id. */
    stepsOf: (chatId: string) => number
    /** The viewer's own live lines; one whose chat is not listed moves under Home Chat. */
    lineLive?: BotLineLive
    finished?: BotSidebarFinishedInput<T>
  } & ({ activeLineId: string | null } | { activeLine: T | undefined })
): BotSidebarTree<T> {
  const lineLive = input.lineLive ?? EMPTY_LINE_LIVE
  const groups = groupBotWorkspacesByChat(
    input.chats,
    input.workspaces,
    input.workspaceChats,
    lineLive,
    input.workspaceChatsByHost,
    input.botHostId,
    input.listedChats
  )
  const liveIds = botLiveWorkspaceIds(input.chats, lineLive)
  const cutOff = unreportedWorkspaceIds(input.chats)
  // Lines under Home Chat whose own chat is not listed (closed, or no tab here).
  const listedChats = new Set(groups.map((group) => group.chat.chatId))
  const originOf = createWorkspaceOriginResolver(
    input.chats,
    input.workspaces,
    input.workspaceChats,
    input.workspaceChatsByHost,
    input.botHostId
  )
  const moved = (line: T): boolean => {
    const chatId = originOf(line)?.chatId
    return chatId !== undefined && !listedChats.has(chatId)
  }
  const isActiveLine =
    'activeLine' in input
      ? (line: T) => line === input.activeLine
      : (line: T) => line.id === input.activeLineId
  const chats = groups.map(({ chat, workspaces }): BotSidebarChatView<T> => {
    const steps = input.stepsOf(chat.chatId)
    const behind = input.finished
    const behindCount = behind
      ? finishedLines(chat.chatId, workspaces, behind, liveIds, isActiveLine)
      : []
    const finished = behind && countedLines(chat.chatId, behindCount, behind, isActiveLine)
    const hidden = new Set(behindCount)
    const shown = workspaces.filter((line) => !hidden.has(line))
    const foldable = shown.length > 0 || Boolean(finished)
    const open = foldable && input.foldOf(chat.chatId) === 'open'
    // With a count, only lines with nothing to say are paged: a failure or a question always shows.
    const mustShow = (line: T): boolean =>
      isActiveLine(line) ||
      (behind !== undefined &&
        (liveIds.has(line.id) ||
          cutOff.has(line.id) ||
          behind.isDone(line) ||
          !behind.isCalm(line)))
    const limit = behind
      ? shown.filter(mustShow).length + CHAT_TREE_CAPS.finishedShown + steps * CHAT_TREE_CAPS.step
      : chatLinesLimit(shown, liveIds, steps)
    const page = visibleWithOverflow(shown, limit, mustShow)
    return {
      chat,
      foldable,
      open,
      trailing: chatTrailing(
        chat,
        foldable && !open,
        movedCounts(chat, workspaces.filter(moved), lineLive)
      ),
      lines: behind ? inPlace(page.visible, behind.placeOf) : page.visible,
      paging:
        page.hiddenCount === 0
          ? null
          : { count: nextStepCount(shown, limit, page.visible.length, mustShow) },
      steps,
      finished: finished ?? null
    }
  })
  const listed = new Set(groups.flatMap((group) => group.workspaces.map((line) => line.id)))
  const homeOpen = chats.some((view) => view.chat.origin === 'home' && view.open)
  const foldedWithoutTab = chats.filter(
    ({ chat, open }) => chat.origin === 'side' && chat.tab === false && !open
  )
  const notes = botSidebarLineNotes(input.chats)
  for (const line of input.workspaces) {
    if (listed.has(line.id) && moved(line) && !notes.has(line.id)) {
      notes.set(line.id, 'from-closed-chat')
    }
  }
  const started = new Set<T>()
  for (const { chat, workspaces } of groups) {
    for (const line of workspaces) {
      const origin = originOf(line)
      if (
        origin?.recorded &&
        origin.chatId === chat.chatId &&
        line.botOwner?.how !== 'handed-over' &&
        // Handed over, or taken over from a closed chat.
        !notes.has(line.id) &&
        !input.roomWorkspaces?.has(line.id)
      ) {
        started.add(line)
      }
    }
  }
  return {
    chats,
    started,
    stray: input.workspaces.filter(
      (line) =>
        isActiveLine(line) &&
        (!listed.has(line.id) ||
          (moved(line) && !homeOpen) ||
          foldedWithoutTab.some((view) => view.lines.includes(line)))
    ),
    notes
  }
}

/** The lines that hold their place, in that order; the others stay between them where they were. */
function inPlace<T>(lines: T[], placeOf: (line: T) => number | undefined): T[] {
  const held = lines
    .flatMap((line) => {
      const place = placeOf(line)
      return place === undefined ? [] : [{ line, place }]
    })
    .sort((a, b) => a.place - b.place)
  let next = 0
  return lines.map((line) => (placeOf(line) === undefined ? line : held[next++]!.line))
}

/** The chat's finished lines: never a live one, one that asks, failed or was cut off, or the open one where it
 *  would not be listed. */
function finishedLines<T extends BotSidebarWorkspaceLike>(
  chatId: string,
  lines: readonly T[],
  { isDone, isCalm, placeOf, shows, isOpen }: BotSidebarFinishedInput<T>,
  liveIds: ReadonlySet<string>,
  isActiveLine: (line: T) => boolean
): T[] {
  const open = isOpen(chatId)
  return lines.filter(
    (line) =>
      isDone(line) &&
      !liveIds.has(line.id) &&
      isCalm(line) &&
      placeOf(line) === undefined &&
      ((open && shows(line)) || !isActiveLine(line))
  )
}

/** Those the filter shows, newest first; a line without a time comes last. */
function countedLines<T>(
  chatId: string,
  lines: readonly T[],
  { doneAt, shows, isOpen, stepsOf }: BotSidebarFinishedInput<T>,
  isActiveLine: (line: T) => boolean
): BotSidebarFinishedLines<T> | null {
  const all = lines.filter(shows).sort((a, b) => (doneAt(b) ?? 0) - (doneAt(a) ?? 0))
  if (all.length === 0) {
    return null
  }
  const open = isOpen(chatId)
  const steps = stepsOf(chatId)
  const limit = (steps + 1) * CHAT_TREE_CAPS.step
  const page = open
    ? visibleWithOverflow(all, limit, isActiveLine)
    : { visible: [], hiddenCount: 0 }
  return {
    all,
    open,
    lines: page.visible,
    paging:
      page.hiddenCount === 0
        ? null
        : { count: nextStepCount(all, limit, page.visible.length, isActiveLine) },
    steps
  }
}

/** Workspaces a worker shows as ended without a report, or as failed. */
function unreportedWorkspaceIds(chats: readonly BotChatTreeChat[]): Set<string> {
  return new Set(
    chats.flatMap((chat) =>
      chat.finished.flatMap(({ worktreeId, state, settledAt }) =>
        worktreeId && (state === 'failed' || settledAt === undefined) ? [worktreeId] : []
      )
    )
  )
}

/** When the newest known worker finished in each workspace where it did and none runs, keyed as `workspaceChatsByHost` is. */
export function finishedBotWorkspaces(
  chats: readonly BotChatTreeChat[]
): Map<string, { at: number | undefined }> {
  const keyOf = ({ hostId, worktreeId }: BotChatTreeWorker): string | undefined =>
    worktreeId && botWorkspaceHostKey(hostId ?? LOCAL_EXECUTION_HOST_ID, worktreeId)
  const newest = new Map<string, BotChatTreeWorker>()
  for (const worker of chats.flatMap((chat) => chat.finished)) {
    const key = keyOf(worker)
    const seen = key && newest.get(key)
    if (key && (!seen || worker.startedAt > seen.startedAt)) {
      newest.set(key, worker)
    }
  }
  const running = new Set(chats.flatMap((chat) => chat.running.map(keyOf)))
  return new Map(
    // One that ended without a report (closed, or its computer restarted) is 'done' too, but never settled.
    [...newest].flatMap(([key, { state, settledAt, settledUndated }]) =>
      state === 'done' && settledAt !== undefined && !running.has(key)
        ? [[key, { at: settledUndated ? undefined : settledAt }] as const]
        : []
    )
  )
}

/** A chat's moved lines as its folded line counts them: waiting on the owner, else running; an idle one
 *  and one a worker the chat already counts runs in are not counted. */
function movedCounts(
  chat: BotChatTreeChat,
  lines: readonly { id: string }[],
  lineLive: BotLineLive
): ChatFoldCounts {
  if (lines.length === 0) {
    return { waiting: 0, running: 0 }
  }
  const counted = new Set(
    chat.running
      .filter((worker) => worker.state === 'needs-you' || botChatTreeWorkerIsWorking(worker))
      .map((worker) => worker.worktreeId)
  )
  const own = lines.filter((line) => lineLive.has(line.id) && !counted.has(line.id))
  const waiting = own.filter((line) => lineLive.get(line.id) === 0).length
  return { waiting, running: own.length - waiting }
}

/** The lines a chat's next step adds: the open line kept past the cap already shows, and a step that
 *  would leave one line hidden shows it too. */
function nextStepCount<T>(
  lines: readonly T[],
  limit: number,
  shown: number,
  isActiveLine: (line: T) => boolean
): number {
  const nextLimit = limit + CHAT_TREE_CAPS.step
  const keptPastNext = shown > limit && lines.findIndex(isActiveLine) >= nextLimit
  const next = Math.min(lines.length, nextLimit) + (keptPastNext ? 1 : 0)
  return (next >= lines.length - 1 ? lines.length : next) - shown
}

/** Folded: what runs or waits (its moved lines' too), else when it last moved. A replying chat's spinner says enough. */
function chatTrailing(
  chat: BotChatTreeChat,
  folded: boolean,
  moved: ChatFoldCounts
): BotSidebarChatTrailing | null {
  const time = chat.lastActiveAt > 0 ? ({ kind: 'time', at: chat.lastActiveAt } as const) : null
  if (folded) {
    const own = chatFoldCounts(chat) ?? { waiting: 0, running: 0 }
    const counts = { waiting: own.waiting + moved.waiting, running: own.running + moved.running }
    return counts.waiting > 0 || counts.running > 0 ? { kind: 'summary', counts } : time
  }
  return chat.live === 'replying' ? null : time
}
