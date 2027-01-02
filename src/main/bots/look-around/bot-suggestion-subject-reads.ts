// How the things suggestions are about stand now, from this host's own records, and the sweep that
// takes suggestions off the list once theirs moved on.
import type { Bot } from '#shared/bot-types'
import type { BotItemLinkView } from '#shared/bots/items/bot-items'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { botChatReads } from '../chats/bot-chat-reads'
import { runCoalescedPrRefresh } from '../items/bot-item-pr-refresh-pool'
import type { BotItemLinkRecord } from '../items/bot-items-schema'
import { isUntaggedUserMessage } from '../turns/bot-turn-rows'
import {
  settleSuggestions,
  subjectKey,
  subjectsOf,
  type SubjectRead,
  type SuggestionSubject
} from './bot-suggestion-subjects'

/** A pull request is asked of GitHub again after this long, and only while a suggestion is about it. */
const PR_FRESH_MS = 10 * 60 * 1000

const prReads = new WeakMap<object, Map<string, { read: SubjectRead; at: number }>>()

const link = (kind: BotItemLinkRecord['kind'], ref: string): BotItemLinkRecord => ({
  itemUid: '',
  kind,
  ref,
  addedEvent: 0
})

function readOfPrState(state: 'open' | 'draft' | 'merged' | 'closed'): SubjectRead {
  return state === 'merged' || state === 'closed' ? 'finished' : 'idle'
}

/** GitHub is asked only when `ask` is set; else what was last read here stands. */
async function readPullRequest(
  runtime: OrcaRuntimeService,
  ref: string,
  ask: boolean
): Promise<SubjectRead> {
  const kept = prReads.get(runtime) ?? new Map()
  prReads.set(runtime, kept)
  const last = kept.get(ref)
  if (ask && (!last || Date.now() - last.at > PR_FRESH_MS)) {
    const found = await runCoalescedPrRefresh(runtime.parts.bots.botItems.refreshPrState, ref)
    kept.set(ref, {
      read: found ? readOfPrState(found.state) : (last?.read ?? null),
      at: Date.now()
    })
  }
  const view = runtime.parts.bots.botItems.join.linkView(link('pr', ref), undefined)
  const cached = view.kind === 'pr' && view.pr?.shown ? readOfPrState(view.pr.state) : null
  const asked = kept.get(ref)?.read ?? null
  return cached === 'finished' || asked === 'finished' ? 'finished' : (asked ?? cached)
}

function readOfWorker(view: BotItemLinkView | undefined): SubjectRead | 'missing' {
  if (view?.kind !== 'dispatch' || view.state === 'unknown') {
    return null
  }
  switch (view.state) {
    case 'working':
      return 'running'
    case 'completed':
    case 'stopped':
      return 'finished'
    case 'failed':
    case 'missing':
      return view.state
  }
}

const workerViews = (runtime: OrcaRuntimeService, links: readonly BotItemLinkRecord[]) =>
  runtime.parts.bots.botItems.join.readCloseGuardLinkViews(links, { pullRequests: false })

async function readItem(
  runtime: OrcaRuntimeService,
  ref: string
): Promise<SubjectRead | 'missing'> {
  const store = await runtime.parts.bots.botItems.existingStore(false)
  const item = await store?.byNumber(Number(ref))
  if (!store || !item) {
    return 'missing'
  }
  if (item.status === 'done' || item.status === 'canceled') {
    return 'finished'
  }
  const links = (await store.links(item.uid)).filter(({ kind }) => kind === 'dispatch')
  const workers = (links.length > 0 ? await workerViews(runtime, links) : []).map(readOfWorker)
  if (workers.includes('running')) {
    return 'running'
  }
  return workers.includes(null) ? null : item.status === 'working' ? 'idle' : 'waiting'
}

function readWorkspace(runtime: OrcaRuntimeService, ref: string): SubjectRead | 'missing' {
  const meta = runtime.parts.host.requireStore().getWorktreeMeta(ref)
  if (!meta) {
    return 'missing'
  }
  const works = (runtime.parts.host.getAgentStatusSnapshotFn?.() ?? []).some(
    (row) => row.worktreeId === ref && row.state === 'working'
  )
  return meta.isArchived ? 'finished' : works ? 'running' : 'idle'
}

function readAutomation(runtime: OrcaRuntimeService, ref: string): SubjectRead | 'missing' {
  const automation = runtime.parts.host
    .requireStore()
    .listAutomations()
    .find(({ id }) => id === ref)
  if (!automation) {
    return 'missing'
  }
  if (!automation.enabled) {
    return 'off'
  }
  const [last] = runtime.parts.commands.automations.listRunsByAutomation([ref]).get(ref) ?? []
  return last?.status === 'dispatch_failed' ? 'failed' : 'idle'
}

/** `missing`: this host has no such thing, which for one it had before means it is over. */
export async function readSubject(
  runtime: OrcaRuntimeService,
  { kind, ref }: Pick<SuggestionSubject, 'kind' | 'ref'>,
  askGitHub: boolean
): Promise<SubjectRead | 'missing'> {
  try {
    switch (kind) {
      case 'item':
        return await readItem(runtime, ref)
      case 'worker':
        return readOfWorker((await workerViews(runtime, [link('dispatch', ref)]))[0])
      case 'workspace':
        return readWorkspace(runtime, ref)
      case 'automation':
        return readAutomation(runtime, ref)
      case 'pr':
        return await readPullRequest(runtime, ref, askGitHub)
    }
  } catch (error) {
    console.warn('[bots] could not read what a suggestion is about', error)
    return null
  }
}

/** When the owner last wrote in the bot's Home Chat after `since`; 0 when they didn't, or it can't be read. */
async function ownerSpokeAfter(
  runtime: OrcaRuntimeService,
  bot: Bot,
  since: number
): Promise<number> {
  if (!bot.chatSessionId) {
    return 0
  }
  const { items } = (await botChatReads(runtime)
    .messagesSince(bot.chatSessionId, since)
    .catch(() => null)) ?? { items: [] }
  return Math.max(
    0,
    ...items.flatMap(({ body, observedAt }) =>
      observedAt !== undefined && isUntaggedUserMessage(body) ? [observedAt] : []
    )
  )
}

/** Takes the bot's suggestions off its list whose subject moved on; reads nothing with none open. */
export async function settleBotSuggestions(
  runtime: OrcaRuntimeService,
  bot: Bot,
  askGitHub = false
): Promise<void> {
  const open = runtime.parts.bots.lookAround
    .get(bot.id)
    .suggestions.filter(({ status }) => status === 'open')
  if (open.length === 0) {
    return
  }
  const subjects = new Map(
    open.flatMap(subjectsOf).map((subject) => [subjectKey(subject), subject] as const)
  )
  const unnamed = open.filter((entry) => entry.subjects === undefined)
  const [reads, spokeAt] = await Promise.all([
    Promise.all(
      [...subjects].map(async ([key, subject]) => {
        const read = await readSubject(runtime, subject, askGitHub)
        return [key, read === 'missing' ? 'finished' : read] as const
      })
    ),
    unnamed.length > 0
      ? ownerSpokeAfter(runtime, bot, Math.min(...unnamed.map(({ createdAt }) => createdAt)))
      : 0
  ])
  runtime.parts.bots.lookAround.update(bot.id, (state) => ({
    state: settleSuggestions(state, new Map(reads), spokeAt, Date.now()),
    result: null
  }))
}

const sweeping = new WeakSet<object>()

/** Every bot's suggestions, on the automation scheduler's minute. */
export async function settleAllSuggestions(runtime: OrcaRuntimeService): Promise<void> {
  if (!runtime.parts.bots.records.enabled() || sweeping.has(runtime)) {
    return
  }
  sweeping.add(runtime)
  try {
    for (const bot of runtime.parts.bots.records.list()) {
      await settleBotSuggestions(runtime, bot, true)
    }
  } finally {
    sweeping.delete(runtime)
  }
}
