export type NextAccountBlock =
  | 'paused'
  | 'notSignedIn'
  | 'coolingDown'
  | 'couldNotCheck'
  | 'historyBlocked'

/** Where automatic switching would go if the account in use ran out now. */
export type NextAccount = {
  /** The account in use this answers for; null is the computer's own login. */
  activeAccountId: string | null
  next:
    | { kind: 'account'; accountId: string }
    | { kind: 'none'; skipped: { id: string; reason: NextAccountBlock }[] }
    /** Switching is off, or never moves this login. */
    | { kind: 'off' }
    /** It differs per model, or too little is known. */
    | { kind: 'unsure' }
}
