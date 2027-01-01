import type { TerminalProcessInspection } from '#shared/terminal/pty/lifecycle/terminal-process-inspection'

type RunTerminal = {
  chatKey: string
  /** Its folder as the computer names it, which a link in the chat's folder spells otherwise. */
  startedIn: string | null
}
/** Which terminals Run opened itself, and for which chat; lost with the window, and then it opens a new one. */
const openedByRun = new Map<string, RunTerminal>()

export function noteRunTerminal(tabId: string, terminal: RunTerminal): void {
  openedByRun.set(tabId, terminal)
}

export type PanelTerminal = {
  tabId: string
  ptyId: string | null
  environmentId: string | null
  createdAt: number
}

/**
 * The terminals that may take the command, best first: the one Run opened for this chat, then those of the
 * person. All on the chat's computer and standing in its folder now, as the popover says.
 */
export async function terminalsForRun({
  tabs,
  activeTabId,
  chatKey,
  environmentId,
  folder,
  folderNow
}: {
  tabs: readonly PanelTerminal[]
  activeTabId: string | null
  chatKey: string
  environmentId: string | null
  folder: string
  folderNow: (terminal: PanelTerminal) => Promise<string | null>
}): Promise<PanelTerminal[]> {
  const fitting: { tab: PanelTerminal; rank: number }[] = []
  for (const tab of tabs) {
    const own = openedByRun.get(tab.tabId)
    // What was half typed in it before this window began is not known, so it is left alone.
    const known = tab.createdAt >= performance.timeOrigin
    if (!tab.ptyId || !known || tab.environmentId !== environmentId) {
      continue
    }
    if (own && own.chatKey !== chatKey) {
      continue
    }
    const now = await folderNow(tab)
    if (now && (sameFolder(now, folder) || (own?.startedIn && sameFolder(now, own.startedIn)))) {
      fitting.push({ tab, rank: (own ? 0 : 2) + (tab.tabId === activeTabId ? 0 : 1) })
    }
  }
  return fitting.sort((a, b) => a.rank - b.rank).map(({ tab }) => tab)
}

/** Only proof counts: a terminal that cannot say what runs in it is taken for a busy one. */
export function provenFree(inspection: TerminalProcessInspection | null): boolean {
  return (
    inspection !== null &&
    'idleShellProven' in inspection &&
    inspection.idleShellProven === true &&
    !inspection.hasChildProcesses
  )
}

/** Two spellings of one folder: macOS keeps /tmp and /var under /private. */
export function sameFolder(a: string, b: string): boolean {
  const plain = (path: string): string =>
    path.replace(/^\/private(?=\/)/, '').replace(/(?<=.)\/+$/, '')
  return a !== '' && plain(a) === plain(b)
}
