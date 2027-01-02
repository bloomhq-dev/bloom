import type { NextAccount, NextAccountBlock } from '#shared/agent-accounts/next-account'
import type { OwnLoginTwin } from '#shared/agent-accounts/own-login-twin'

/** What the page and the small window may say about the account after the one in use. */
export type NextInLine =
  | { kind: 'account'; accountId: string }
  | { kind: 'none'; skipped: { id: string; reason: NextAccountBlock }[] }

/** The main process's answer, or null while it is not sure or answers for another account. */
export function nextInLine(
  answer: NextAccount | null,
  /** The selected saved account, or null for the computer's own login. */
  activeAccountId: string | null,
  ownLogin: OwnLoginTwin
): NextInLine | null {
  if (!answer || answer.activeAccountId !== activeAccountId) {
    return null
  }
  // The own login in use and its saved account are one row, so that row can't follow itself.
  const shownInUse = activeAccountId ?? (ownLogin.kind === 'same' ? ownLogin.accountId : null)
  const { next } = answer
  if (next.kind === 'account') {
    return next.accountId === shownInUse ? null : next
  }
  if (next.kind !== 'none') {
    return null
  }
  const skipped = next.skipped.filter(({ id }) => id !== shownInUse)
  return skipped.length > 0 ? { kind: 'none', skipped } : null
}

/** The row an own login shares; null when it has one of its own. */
export function joinedAccountId(
  twin: OwnLoginTwin,
  {
    onHost,
    shownIds,
    ownRowDoesMore
  }: {
    onHost: boolean
    shownIds: readonly string[]
    /** Choosing it also resets WSL, or cannot; its own row says so. */
    ownRowDoesMore: boolean
  }
): string | null {
  return twin.kind === 'same' && onHost && !ownRowDoesMore && shownIds.includes(twin.accountId)
    ? twin.accountId
    : null
}

/** Where Undo after a switch goes back to; null when that account is gone or nothing changed. */
export function switchUndoTarget(
  before: { accounts: readonly { id: string }[]; activeAccountId: string | null },
  after: { accounts: readonly { id: string }[]; activeAccountId: string | null }
): { accountId: string | null } | null {
  const previous = before.activeAccountId
  if (previous === after.activeAccountId) {
    return null
  }
  return previous === null || after.accounts.some(({ id }) => id === previous)
    ? { accountId: previous }
    : null
}
