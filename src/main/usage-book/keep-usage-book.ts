import { isHostShuttingDown } from '../host/host-shutdown-state'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'

/** After a start the computer is busy enough. */
const FIRST_MS = 5 * 60_000
/** Well within the 30 days after which Claude deletes its logs, and cheap: only what is new is read. */
const EVERY_MS = 6 * 3_600_000

/** Keeps the day-book whole when nobody opens the page. */
export function keepUsageBook(runtime: OrcaRuntimeService): void {
  const sync = (): void => {
    if (!isHostShuttingDown()) {
      import('./usage-book-runtime')
        .then(({ usageBookOf }) => usageBookOf(runtime).sync())
        .catch((error: unknown) => console.warn('[usage-book] could not read new work', error))
    }
  }
  setTimeout(() => {
    sync()
    setInterval(sync, EVERY_MS).unref?.()
  }, FIRST_MS).unref?.()
}
