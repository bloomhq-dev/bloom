// Fills the day-book on the usage worker, a few seconds of reading per call, newest logs first, so
// the last days are there at once and a stop at any point loses nothing.
import { errorMessage } from '#shared/errors/error-message'
import type {
  UsageBookAgent,
  UsageBookFill,
  UsageBookLimitPeriod
} from '#shared/usage-book/usage-book'
import { listClaudeTranscriptFiles } from '../claude-usage/transcript-file-discovery'
import { listCodexSessionFiles } from '../codex-usage/codex-session-file-discovery'
import { listMuseSessionLogFiles } from '../muse-usage/muse-session-log-discovery'
import {
  listOpenCodeDatabases,
  listOpenCodeDatabasesInDirectory
} from '../opencode-usage/opencode-database-discovery'
import type { UsageScanWorktreeRef } from '../usage/provider-lifecycle/usage-provider-contract'
import {
  formatLocalDay,
  getUsageTimeZoneKey
} from '../usage/reporting/range-query/usage-calendar-range'
import { UsageScanReadBudget } from '../usage/source-input/usage-scan-pacing'
import { defaultUsageProjectLabel } from '../usage/worktree-attribution/usage-path-comparison'
import { createUsageWorktreeResolver } from '../usage/worktree-attribution/usage-worktree-resolver'
import { changedLogs, type AgentLog } from './logs/agent-log'
import { readClaudeLog } from './logs/claude-log'
import { readCodexLog } from './logs/codex-log'
import { readMuseLog } from './logs/muse-log'
import { changedOpenCodeDatabases, readOpenCodeDatabase } from './logs/opencode-log'
import { UsageBook, type BookOwner } from './usage-book-file'

export type UsageBookFillRequest = {
  path: string
  /** Only agents the person switched on are ever read. */
  agents: UsageBookAgent[]
  claudeProfileDirs: string[]
  openCodeDataDirs: string[]
  worktrees: UsageScanWorktreeRef[]
  projectNames: [repoId: string, name: string][]
  owners: BookOwner[]
  limits: UsageBookLimitPeriod[]
  /** By id; kept, so a bot that is gone still has its name. */
  botNames: Record<string, string>
}

export type UsageBookFillAnswer = { more: boolean; fill: UsageBookFill }

const BITE_MS = 1500
/** Small logs share one write; a chat of many helpers is hundreds of files. */
const WRITE_EVERY_MS = 200

type Plan = {
  path: string
  agents: string
  left: AgentLog[]
  museSessions: Map<string, string>
  totalBytes: number
  doneBytes: number
  failed: string | null
  budget: UsageScanReadBudget
}

/** One per worker: what is left to read is remembered here, what was read is in the book. */
export class UsageBookFiller {
  private plan: Plan | null = null

  constructor(private readonly biteMs = BITE_MS) {}

  async readNext(request: UsageBookFillRequest): Promise<UsageBookFillAnswer> {
    const book = UsageBook.open(request.path)
    try {
      const agents = [...request.agents].sort().join()
      if (this.plan?.path !== request.path || this.plan.agents !== agents) {
        this.plan = null
      }
      book.write(() => {
        book.moveToTimeZone(getUsageTimeZoneKey())
        request.owners.forEach((owner) => book.putOwner(owner))
        request.limits.forEach((limit) => book.putLimitPeriod(limit))
        book.addBotNames(request.botNames)
        book.setFact('agentsOn', JSON.stringify(request.agents))
      })
      const plan = (this.plan ??= await makePlan(book, request, agents))
      await this.readSome(book, plan)
      const projectOf = await projectNamer(request)
      const more = plan.left.length > 0
      const fill: UsageBookFill = {
        doneBytes: plan.doneBytes,
        totalBytes: plan.totalBytes,
        sinceDay: more && plan.left[0] ? formatLocalDay(new Date(plan.left[0].changedAt)) : null
      }
      book.write(() => {
        book.nameProjects(projectOf)
        book.setFact('fill', more ? JSON.stringify(fill) : null)
        if (!more) {
          book.setFact('failed', plan.failed)
          book.setFact('readAt', String(Date.now()))
        }
      })
      if (!more) {
        this.plan = null
      }
      return { more, fill }
    } catch (error) {
      this.plan = null
      throw error
    } finally {
      book.close()
    }
  }

  private async readSome(book: UsageBook, plan: Plan): Promise<void> {
    const stopAt = Date.now() + this.biteMs
    let writes: (() => void)[] = []
    let writeAt = Date.now() + WRITE_EVERY_MS
    const write = (): void => {
      const ready = writes
      writes = []
      if (ready.length > 0) {
        book.write(() => ready.forEach((put) => put()))
      }
      writeAt = Date.now() + WRITE_EVERY_MS
    }
    while (plan.left.length > 0 && Date.now() < stopAt) {
      const log = plan.left[0]!
      try {
        writes.push(await readLog(book, log, plan.museSessions))
      } catch (error) {
        // One log that cannot be read must not keep the others out; it is tried again next time.
        plan.failed ??= errorMessage(error)
        console.warn('[usage-book] Could not read a log:', error)
      }
      plan.left.shift()
      plan.doneBytes += log.bytes
      if (Date.now() >= writeAt) {
        write()
      }
      await plan.budget.consume(log.bytes)
    }
    write()
  }
}

async function makePlan(
  book: UsageBook,
  request: UsageBookFillRequest,
  agents: string
): Promise<Plan> {
  const museSessions = new Map<string, string>()
  let failed: string | null = null
  const list: Record<UsageBookAgent, () => Promise<AgentLog[]>> = {
    claude: async () =>
      listed('claude', await listClaudeTranscriptFiles(request.claudeProfileDirs)),
    codex: async () => listed('codex', await listCodexSessionFiles()),
    muse: async () => {
      const logs = await listMuseSessionLogFiles()
      logs.forEach(({ path, sessionId }) => museSessions.set(path, sessionId))
      return listed(
        'muse',
        logs.map(({ path }) => path)
      )
    },
    opencode: async () => {
      const found = await Promise.all([
        listOpenCodeDatabases(),
        ...request.openCodeDataDirs.map((dir) => listOpenCodeDatabasesInDirectory(dir))
      ])
      const paths = [...new Set(found.flat())]
      forgetGone('opencode', paths)
      return changedOpenCodeDatabases(paths, book.logs('opencode'))
    }
  }
  const forgetGone = (agent: UsageBookAgent, paths: readonly string[]): void => {
    const here = new Set(paths)
    const gone = [...book.logs(agent).keys()].filter((path) => !here.has(path))
    if (gone.length > 0) {
      book.write(() => gone.forEach((path) => book.forgetLog(path)))
    }
  }
  const listed = (agent: UsageBookAgent, paths: readonly string[]): Promise<AgentLog[]> => {
    forgetGone(agent, paths)
    return changedLogs(agent, paths, book.logs(agent))
  }
  const left: AgentLog[] = []
  for (const agent of request.agents) {
    try {
      for (const log of await list[agent]()) {
        left.push(log)
      }
    } catch (error) {
      failed ??= errorMessage(error)
      console.warn(`[usage-book] Could not list the logs of ${agent}:`, error)
    }
  }
  left.sort((a, b) => b.changedAt - a.changedAt)
  return {
    path: request.path,
    agents,
    left,
    museSessions,
    totalBytes: left.reduce((sum, log) => sum + log.bytes, 0),
    doneBytes: 0,
    failed,
    budget: new UsageScanReadBudget()
  }
}

/** Reads one log and returns how to write it, for one step together with others. */
async function readLog(
  book: UsageBook,
  log: AgentLog,
  museSessions: ReadonlyMap<string, string>
): Promise<() => void> {
  const { agent, path, stamp, born } = log
  const resume = book.resumeOf(path)
  const now = Date.now()
  if (agent === 'opencode') {
    const { chats, resume: next } = readOpenCodeDatabase(path, resume)
    return () => {
      for (const { session, requests } of chats) {
        book.replaceSession(agent, session, requests, born, now)
      }
      book.putLog(agent, { path, stamp, resume: next })
    }
  }
  const reading =
    agent === 'claude'
      ? await readClaudeLog(path, resume)
      : agent === 'codex'
        ? await readCodexLog(path, resume)
        : await readMuseLog(path, museSessions.get(path) ?? path)
  return () => {
    book.putRequests(agent, reading.requests, born, now)
    book.putLog(agent, { path, stamp, resume: reading.resume })
  }
}

/** A folder of a project, a folder workspace, or just the folder. */
async function projectNamer({
  worktrees,
  projectNames
}: UsageBookFillRequest): Promise<(cwd: string) => { key: string; name: string }> {
  const resolve = await createUsageWorktreeResolver(worktrees)
  const names = new Map(projectNames)
  return (cwd) => {
    const found = resolve(cwd)
    return found
      ? { key: `project:${found.repoId}`, name: names.get(found.repoId) ?? found.displayName }
      : { key: `folder:${cwd}`, name: defaultUsageProjectLabel(cwd) }
  }
}
