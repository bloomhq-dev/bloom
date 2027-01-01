// The day-book's place in the usage service: it answers from the book at once and keeps it filled.
import { join } from 'node:path'
import { z } from 'zod'
import { errorMessage } from '#shared/errors/error-message'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import {
  USAGE_BOOK_AGENTS,
  type UsageBookAgent,
  type UsageBookLimitPeriod,
  type UsageBookPeriod,
  type UsageBookView
} from '#shared/usage-book/usage-book'
import { fillUsageBookViaWorker } from '../usage/scan-worker/usage-scan-worker-spawn'
import type { UsageStoreHost } from '../usage/usage-store-host'
import { createWorktreeRefs } from '../usage/worktree-attribution/usage-worktree-refs'
import type { BookOwner } from './usage-book-file'
import { readUsageBook } from './usage-book-view'

export const USAGE_BOOK_FILE = 'usage-book.sqlite'

/** The switch per agent is Orca's own: what was on or off before the day-book stays so. */
type AgentSwitch = {
  whenLoaded: () => Promise<void>
  getScanState: () => { enabled: boolean }
  setEnabled: (enabled: boolean) => unknown
}

// Both only ever come from this host's own runtime, which made them from these types.
const readSchema = lazyZodSchema(() => z.custom<UsageBookPeriod>((value) => value !== undefined))
const syncSchema = lazyZodSchema(() =>
  z.object({
    owners: z.array(z.custom<BookOwner>()),
    limits: z.array(z.custom<UsageBookLimitPeriod>()),
    botNames: z.record(z.string(), z.string())
  })
)

export function createUsageBookService(
  host: UsageStoreHost,
  switches: Record<UsageBookAgent, AgentSwitch>
) {
  const path = join(host.userDataPath, USAGE_BOOK_FILE)
  let filling: Promise<void> | null = null
  let again = false
  let failed: string | null = null
  let owners = new Map<string, BookOwner>()
  let limits: UsageBookLimitPeriod[] = []
  let botNames: Record<string, string> = {}
  let loaded = false
  let stopping = false

  const agentsOn = async (): Promise<UsageBookAgent[]> => {
    await Promise.all(Object.values(switches).map((agent) => agent.whenLoaded()))
    loaded = true
    return USAGE_BOOK_AGENTS.filter((agent) => switches[agent].getScanState().enabled)
  }

  const fillOnce = async (): Promise<boolean> => {
    const agents = await agentsOn()
    if (agents.length === 0 || stopping || host.signal.aborted) {
      return false
    }
    const [{ repoIds, worktreesByRepo }, claudeProfileDirs, openCodeDataDirs] = await Promise.all([
      host.readCatalog(),
      host.claudeProfileDirs(),
      host.openCodeAccountDataDirs()
    ])
    const taken = { owners, limits }
    owners = new Map()
    limits = []
    try {
      const { more } = await fillUsageBookViaWorker({
        path,
        agents,
        claudeProfileDirs,
        openCodeDataDirs,
        worktrees: createWorktreeRefs(
          repoIds.map((id) => ({ id })),
          new Map(worktreesByRepo)
        ),
        projectNames: worktreesByRepo.flatMap(([repoId, [main]]) =>
          main ? [[repoId, main.displayName] as [string, string]] : []
        ),
        owners: [...taken.owners.values()],
        limits: taken.limits,
        botNames
      })
      return more
    } catch (error) {
      owners = new Map([...taken.owners, ...owners])
      limits = [...taken.limits, ...limits]
      throw error
    }
  }

  const fill = async (): Promise<void> => {
    try {
      do {
        again = false
        while (await fillOnce()) {
          // Each round is a few seconds of reading.
        }
      } while (again)
      failed = null
    } catch (error) {
      if (!stopping && !host.signal.aborted) {
        failed = errorMessage(error)
        console.warn('[usage-book] Could not fill the day-book:', error)
      }
    } finally {
      filling = null
    }
  }

  const start = (): void => {
    if (filling) {
      again = true
    } else {
      filling = fill()
    }
  }

  return {
    /** Starts reading what is new and returns at once. */
    sync(raw: unknown): void {
      const given = syncSchema.parse(raw)
      given.owners.forEach((owner) => owners.set(`${owner.agent}:${owner.session}`, owner))
      limits = [...limits, ...given.limits]
      botNames = { ...botNames, ...given.botNames }
      start()
    },
    async read(raw: unknown): Promise<UsageBookView> {
      const view = readUsageBook(path, readSchema.parse(raw))
      return {
        ...view,
        agentsOn: loaded || view.agentsOn === null ? await agentsOn() : view.agentsOn,
        // Before the first step is written there is nothing in the book to tell that it is busy.
        fill: view.fill ?? (filling && !view.readAt ? NOTHING_READ : null),
        failed: failed ?? view.failed
      }
    },
    /** One yes for every agent, or one no. What was counted stays. */
    async setReading(raw: unknown): Promise<void> {
      const { on } = z.object({ on: z.boolean() }).parse(raw)
      await agentsOn()
      for (const agent of USAGE_BOOK_AGENTS) {
        await switches[agent].setEnabled(on)
      }
      start()
    },
    /** The worker stops with the service; a step cut short is simply read again. */
    settled: async (): Promise<void> => {
      stopping = true
      await filling
    }
  }
}

const NOTHING_READ = { doneBytes: 0, totalBytes: 0, sinceDay: null }
