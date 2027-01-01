// Puts a command of a chat in the Terminal panel, on the chat's computer and in its folder. Only a press of Run calls it.
import { terminalInputOf } from '@/components/dictation/dictation-insertion-target'
import { resolvePasteIngestHostPlatform } from '@/lib/agent-session/messaging/paste/agent-paste-enter-delay'
import { remotePtyOwnerMachineForPtyId } from '@/runtime/hosted-terminals/identity/pty-owner-machine-platform'
import {
  getRemoteRuntimePtyEnvironmentId,
  getRemoteRuntimeTerminalHandle
} from '@/runtime/hosted-terminals/identity/remote-runtime-pty-owner'
import { inspectRuntimeTerminalProcess } from '@/runtime/hosted-terminals/inspection/runtime-terminal-process-inspection'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { revealFloatingWorkspacePanel } from '@/store/workspaces/floating/floating-workspace-panel-reveal'
import { withTimeout } from '#shared/concurrency/promise-timeout-fallback'
import type { RuntimeTerminalPathResolution } from '#shared/terminal/runtime-terminal-file-path'
import type { RuntimeMobileSessionCreateTerminalResult } from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import { FLOATING_TERMINAL_WORKTREE_ID } from '#shared/workspace/identity/floating-workspace-id'
import {
  noteRunTerminal,
  provenFree,
  sameFolder,
  terminalsForRun,
  type PanelTerminal
} from './pick-panel-terminal'
import { keepServerTerminal } from '@/store/terminals/hydration/server-panel-terminals'
import { SHOW_TERMINAL_PANEL_EVENT } from '@/components/looks/studio/show-terminal-panel-event'

export type RunPlace = {
  chatKey: string
  /** Null is this computer. */
  environmentId: string | null
  folder: string
  /** The server's name for its tab. */
  computer: string | null
}

export type RunResult = 'sent' | 'no-terminal' | 'no-folder' | 'not-ready' | 'no-paste' | 'not-sent'

const PROMPT_WAIT_MS = 15_000
/** A shell without bracketed paste never says that it is ready. */
const PLAIN_PROMPT_WAIT_MS = 5_000
const INSPECT_WAIT_MS = 2_500
const LOOK_EVERY_MS = 60

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function panelTerminals(): { tabs: PanelTerminal[]; activeTabId: string | null } {
  const state = useAppStore.getState()
  const tabs = (state.tabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID] ?? []).map((tab) => {
    const ptyId = state.ptyIdsByTabId[tab.id]?.[0] ?? tab.ptyId
    return {
      tabId: tab.id,
      ptyId,
      environmentId: ptyId ? getRemoteRuntimePtyEnvironmentId(ptyId) : null,
      createdAt: tab.createdAt
    }
  })
  return { tabs, activeTabId: state.activeTabIdByWorktree[FLOATING_TERMINAL_WORKTREE_ID] ?? null }
}

async function folderNow({
  ptyId,
  environmentId
}: Pick<PanelTerminal, 'ptyId' | 'environmentId'>): Promise<string | null> {
  if (!ptyId) {
    return null
  }
  const asked = environmentId
    ? callRuntimeRpc<RuntimeTerminalPathResolution>(
        { kind: 'environment', environmentId },
        'files.resolveTerminalPath',
        {
          worktree: toRuntimeWorktreeSelector(FLOATING_TERMINAL_WORKTREE_ID),
          pathText: '.',
          terminal: getRemoteRuntimeTerminalHandle(ptyId)
        },
        { timeoutMs: INSPECT_WAIT_MS }
      ).then(({ absolutePath }) => absolutePath)
    : window.api.pty.getCwd(ptyId)
  return withTimeout(
    asked.then(
      (folder) => folder?.trim() || null,
      () => null
    ),
    INSPECT_WAIT_MS,
    null
  )
}

async function isFree(ptyId: string): Promise<boolean> {
  const inspection = await withTimeout(
    inspectRuntimeTerminalProcess(ptyId, { scanChildProcesses: true }).catch(() => null),
    INSPECT_WAIT_MS,
    null
  )
  return provenFree(inspection)
}

function showPanel(): boolean {
  appStoreActions.setRightSidebarOpen(true)
  const shown = revealFloatingWorkspacePanel(useAppStore.getState())
  window.dispatchEvent(new Event(SHOW_TERMINAL_PANEL_EVENT))
  return shown
}

/** At its prompt, with nothing typed. Mounted first: a tab out of sight has no screen to ask. */
async function readyAtPrompt(tabId: string, waitMs: number): Promise<boolean> {
  const end = Date.now() + waitMs
  for (;;) {
    const pane = terminalInputOf(tabId)?.onlyPane()
    if (pane?.connected && pane.takesPaste) {
      return !pane.hasDraft
    }
    if (Date.now() >= end) {
      return false
    }
    await pause(LOOK_EVERY_MS)
  }
}

async function freeTerminal(place: RunPlace): Promise<string | null> {
  const candidates = await terminalsForRun({
    ...panelTerminals(),
    chatKey: place.chatKey,
    environmentId: place.environmentId,
    folder: place.folder,
    folderNow
  })
  for (const { tabId, ptyId } of candidates) {
    if (ptyId === null || !(await isFree(ptyId))) {
      continue
    }
    const before = panelTerminals().activeTabId
    appStoreActions.setActiveTab(tabId)
    if ((await readyAtPrompt(tabId, 2_000)) && (await isFree(ptyId))) {
      return tabId
    }
    if (before) {
      appStoreActions.setActiveTab(before)
    }
  }
  return null
}

async function newServerTerminal(place: RunPlace, environmentId: string): Promise<string | null> {
  const { tab, startupCwdFallback } =
    await callRuntimeRpc<RuntimeMobileSessionCreateTerminalResult>(
      { kind: 'environment', environmentId },
      'session.tabs.createTerminal',
      {
        // The server's own floating terminals: a chat's workspace there would show it as a tab of the chat.
        worktree: toRuntimeWorktreeSelector(FLOATING_TERMINAL_WORKTREE_ID),
        cwd: place.folder,
        activate: false,
        select: false
      },
      { timeoutMs: 15_000 }
    )
  const handle = tab.status === 'ready' ? tab.terminal : null
  if (!handle) {
    return null
  }
  if (startupCwdFallback || !tab.startupCwd || !sameFolder(tab.startupCwd, place.folder)) {
    await callRuntimeRpc({ kind: 'environment', environmentId }, 'terminal.close', {
      terminal: handle
    }).catch(() => undefined)
    throw new WrongFolder()
  }
  const ptyId = keepServerTerminal(
    { tabId: tab.parentTabId, leafId: tab.leafId },
    handle,
    environmentId
  )
  // The server's own ids: its pane is found by them.
  return appStoreActions.createTab(FLOATING_TERMINAL_WORKTREE_ID, undefined, undefined, {
    id: tab.parentTabId,
    initialLeafId: tab.leafId,
    initialPtyId: ptyId,
    ...(place.computer ? { quickCommandLabel: place.computer } : {})
  }).id
}

class WrongFolder extends Error {}

async function newLocalTerminal(folder: string): Promise<string> {
  // In a folder that is gone the shell would start somewhere else.
  if (!(await window.api.shell.pathExists(folder))) {
    throw new WrongFolder()
  }
  return appStoreActions.createTab(FLOATING_TERMINAL_WORKTREE_ID, undefined, undefined, {
    initialCwd: folder
  }).id
}

async function put(tabId: string, text: string, enter: boolean): Promise<RunResult> {
  const input = terminalInputOf(tabId)
  const pane = input?.onlyPane()
  if (!input || !pane?.ptyId || pane.hasDraft) {
    return 'not-ready'
  }
  const host = resolvePasteIngestHostPlatform(remotePtyOwnerMachineForPtyId(pane.ptyId))
  // Without bracketed paste every line break is an Enter and a tab completes a name.
  if (host === 'win32' || (!pane.takesPaste && /[\n\t]/.test(text))) {
    return 'no-paste'
  }
  if (!(await input.insert(text, pane.paneId))) {
    return 'not-sent'
  }
  if (enter) {
    const bytes = new TextEncoder().encode(text).byteLength
    await input.pressEnter(pane.paneId, () => input.onlyPane()?.ptyId === pane.ptyId, bytes)
  }
  return 'sent'
}

async function runNow(place: RunPlace, text: string, enter: boolean): Promise<RunResult> {
  if (!showPanel()) {
    return 'no-terminal'
  }
  const free = await freeTerminal(place)
  if (free) {
    return put(free, text, enter)
  }
  let tabId: string | null
  try {
    tabId = place.environmentId
      ? await newServerTerminal(place, place.environmentId)
      : await newLocalTerminal(place.folder)
  } catch (error) {
    return error instanceof WrongFolder ? 'no-folder' : 'no-terminal'
  }
  if (!tabId) {
    return 'no-terminal'
  }
  if (!(await readyAtPrompt(tabId, PLAIN_PROMPT_WAIT_MS))) {
    const ptyId = terminalInputOf(tabId)?.onlyPane()?.ptyId
    // A start-up file that still works or asks something is a running program too.
    const plainShell = Boolean(ptyId && (await isFree(ptyId)))
    if (!plainShell && !(await readyAtPrompt(tabId, PROMPT_WAIT_MS - PLAIN_PROMPT_WAIT_MS))) {
      return 'not-ready'
    }
  }
  const ptyId = terminalInputOf(tabId)?.onlyPane()?.ptyId ?? null
  const startedIn = await folderNow({ ptyId, environmentId: place.environmentId })
  noteRunTerminal(tabId, { chatKey: place.chatKey, startedIn })
  return put(tabId, text, enter)
}

let last: Promise<unknown> = Promise.resolve()

/** One at a time, or two presses could take one terminal for free. */
export function runInTerminalPanel(
  place: RunPlace,
  text: string,
  { enter }: { enter: boolean }
): Promise<RunResult> {
  const run = last.then(() => runNow(place, text, enter))
  last = run.catch(() => undefined)
  return run
}
