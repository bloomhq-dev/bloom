import { describe, expect, it } from 'vitest'
import { accountSentenceName, managedAccountFactsDiffer } from './account-sentence-names'
import { joinedAccountId, nextInLine, switchUndoTarget } from './account-standing'

const NO_TWIN = { kind: 'none' } as const
const SAME = { kind: 'same', accountId: 'poppy' } as const

describe('nextInLine', () => {
  it('names the account the main process would pick, only for the account in use', () => {
    const answer = {
      activeAccountId: 'poppy',
      next: { kind: 'account', accountId: 'daisy' }
    } as const
    expect(nextInLine(answer, 'poppy', NO_TWIN)).toEqual({ kind: 'account', accountId: 'daisy' })
    expect(nextInLine(answer, 'daisy', NO_TWIN)).toBeNull()
    expect(nextInLine(answer, null, NO_TWIN)).toBeNull()
  })

  it('says nothing when the answer is unsure or missing', () => {
    expect(nextInLine(null, 'poppy', NO_TWIN)).toBeNull()
    expect(
      nextInLine({ activeAccountId: 'poppy', next: { kind: 'unsure' } }, 'poppy', NO_TWIN)
    ).toBeNull()
  })

  it('never lets a joined row follow itself', () => {
    expect(
      nextInLine(
        { activeAccountId: null, next: { kind: 'account', accountId: 'poppy' } },
        null,
        SAME
      )
    ).toBeNull()
    expect(
      nextInLine(
        {
          activeAccountId: null,
          next: {
            kind: 'none',
            skipped: [
              { id: 'poppy', reason: 'coolingDown' },
              { id: 'daisy', reason: 'paused' }
            ]
          }
        },
        null,
        SAME
      )
    ).toEqual({ kind: 'none', skipped: [{ id: 'daisy', reason: 'paused' }] })
  })
})

describe('joinedAccountId', () => {
  const shown = { onHost: true, shownIds: ['poppy', 'daisy'], ownRowDoesMore: false }

  it('joins only what is proven to be the same', () => {
    expect(joinedAccountId(SAME, shown)).toBe('poppy')
    expect(joinedAccountId({ kind: 'maybe', accountIds: ['poppy'] }, shown)).toBeNull()
    expect(joinedAccountId(NO_TWIN, shown)).toBeNull()
  })

  it('keeps the own row where it does more or its twin is not listed', () => {
    expect(joinedAccountId(SAME, { ...shown, ownRowDoesMore: true })).toBeNull()
    expect(joinedAccountId(SAME, { ...shown, onHost: false })).toBeNull()
    expect(joinedAccountId(SAME, { ...shown, shownIds: ['daisy'] })).toBeNull()
  })
})

describe('switchUndoTarget', () => {
  const accounts = [{ id: 'poppy' }, { id: 'daisy' }]

  it('goes back to the account from before, also the own login', () => {
    expect(
      switchUndoTarget(
        { accounts, activeAccountId: 'poppy' },
        { accounts, activeAccountId: 'daisy' }
      )
    ).toEqual({ accountId: 'poppy' })
    expect(
      switchUndoTarget({ accounts, activeAccountId: null }, { accounts, activeAccountId: 'daisy' })
    ).toEqual({ accountId: null })
  })

  it('has nowhere to go when nothing changed or the account is gone', () => {
    expect(
      switchUndoTarget(
        { accounts, activeAccountId: 'daisy' },
        { accounts, activeAccountId: 'daisy' }
      )
    ).toBeNull()
    expect(
      switchUndoTarget(
        { accounts, activeAccountId: 'poppy' },
        { accounts: [{ id: 'daisy' }], activeAccountId: 'daisy' }
      )
    ).toBeNull()
  })
})

describe('two subscriptions on one address', () => {
  const rows = [
    { id: 'max', name: 'poppy@example.com', facts: ['Max', 'Personal'] },
    { id: 'team', name: 'Poppy@example.com', facts: ['Team', 'Petal Works'] },
    { id: 'daisy', name: 'daisy@example.com', facts: ['Pro'] }
  ]

  it('tells them apart in a sentence and marks what differs', () => {
    expect(accountSentenceName(rows, 'max')).toBe('poppy@example.com (Max, Personal)')
    expect(accountSentenceName(rows, 'team')).toBe('Poppy@example.com (Team, Petal Works)')
    expect(accountSentenceName(rows, 'daisy')).toBe('daisy@example.com')
    expect([...managedAccountFactsDiffer(rows)]).toEqual(['max', 'team'])
  })
})
