// The terminal under Claude's three steps. A token shows in it, so it has a way of its own between the window
// and the process: no list of terminals, no command and no paired device knows it.
import { CLAUDE_TOKEN_SECRET } from './cloud-machines'

/** All it can run. `npx … secrets set` and not `instabox …`: that one is on the search path of later terminals only. */
export const CLAUDE_TOKEN_COMMANDS = {
  make: 'claude setup-token',
  // Without it InstaBox also puts its own skills in the folders of Claude, Codex and Gemini.
  program: 'npx instabox@latest --no-skills',
  keep: `npx instabox@latest secrets set ${CLAUDE_TOKEN_SECRET} --ai anthropic`
} as const

export type ClaudeTokenStep = keyof typeof CLAUDE_TOKEN_COMMANDS

/** A token is one line of 108 characters. Narrower, Claude breaks it in two and a copy of it does not work. */
export const PRIVATE_TERMINAL_COLUMNS = 120

export const PRIVATE_TERMINAL_CHANNELS = [
  'privateTerminal:run',
  'privateTerminal:write',
  'privateTerminal:resize',
  'privateTerminal:close'
] as const
export const PRIVATE_TERMINAL_EVENT = 'privateTerminal:event'

export type PrivateTerminalRun = { step: ClaudeTokenStep; cols: number; rows: number }
export type PrivateTerminalRunning = { ok: true; id: string } | { ok: false; why: string }
export type PrivateTerminalEvent =
  | { kind: 'data'; id: string; data: string }
  | { kind: 'exit'; id: string; well: boolean }

export type PrivateTerminalApi = {
  run: (args: PrivateTerminalRun) => Promise<PrivateTerminalRunning>
  write: (args: { id: string; data: string }) => Promise<void>
  resize: (args: { id: string; cols: number; rows: number }) => Promise<void>
  close: () => Promise<void>
  onEvent: (listener: (event: PrivateTerminalEvent) => void) => () => void
}

/** Where InstaBox shows a new key, once. */
export function isInstaboxKeyPage(url: string): boolean {
  const page = URL.parse(url)
  return page?.hostname === 'dashboard.instabox.sh' && /^\/api-keys(?:\/|$)/.test(page.pathname)
}
