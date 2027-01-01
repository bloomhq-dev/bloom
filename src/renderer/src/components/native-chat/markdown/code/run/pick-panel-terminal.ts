import type { TerminalProcessInspection } from '#shared/terminal/pty/lifecycle/terminal-process-inspection'

/** Which terminals Run opened itself, and for which chat; lost with the window, and then it opens a new one. */
const openedByRun = new Map<string, string>()

export function noteRunTerminal(tabId: string, chatKey: string): void {
  openedByRun.set(tabId, chatKey)
}

export type PanelTerminal = {
  tabId: string
  ptyId: string | null
  environmentId: string | null
  createdAt: number
}

/**
 * The terminals that may take the command, best first: the one Run opened for this chat, wherever it has
 * gone since, then those on this computer that stand in the chat's folder.
 */
export async function terminalsForRun({
  tabs,
  activeTabId,
  chatKey,
  environmentId,
  isChatFolder
}: {
  tabs: readonly PanelTerminal[]
  activeTabId: string | null
  chatKey: string
  environmentId: string | null
  isChatFolder: (ptyId: string) => Promise<boolean>
}): Promise<PanelTerminal[]> {
  const here = tabs.filter((tab) => tab.ptyId !== null && tab.environmentId === environmentId)
  const own = here.filter((tab) => openedByRun.get(tab.tabId) === chatKey)
  const others = environmentId === null ? here.filter((tab) => !openedByRun.has(tab.tabId)) : []
  const fitting: PanelTerminal[] = []
  for (const tab of others) {
    // What was half typed in it before this window began is not known, so it is left alone.
    if (
      tab.createdAt >= performance.timeOrigin &&
      tab.ptyId !== null &&
      (await isChatFolder(tab.ptyId))
    ) {
      fitting.push(tab)
    }
  }
  const activeFirst = (a: PanelTerminal, b: PanelTerminal): number =>
    Number(b.tabId === activeTabId) - Number(a.tabId === activeTabId)
  return [...own.sort(activeFirst), ...fitting.sort(activeFirst)]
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
