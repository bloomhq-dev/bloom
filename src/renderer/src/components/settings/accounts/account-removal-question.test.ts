import { expect, it } from 'vitest'
import { accountRemovalQuestion } from './account-removal-question'

const t = (_key: string, text: string, values?: Record<string, unknown>): string =>
  text.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name]))

const ownLogin = { start: "This Mac's own login", inside: "this Mac's own login" }

it("says that the computer's own login stays when a joined row is removed", () => {
  const question = accountRemovalQuestion(
    {
      provider: 'claude',
      account: 'poppy@example.com',
      host: 'this device',
      ownLogin,
      joined: true,
      inUse: false
    },
    t
  )
  expect(question.title).toBe('Remove poppy@example.com from Bloom?')
  expect(question.text).toContain(
    "This Mac's own login, which is the same account, stays as it is."
  )
})

it('says nothing about that login when the row is not joined and not in use', () => {
  const { text } = accountRemovalQuestion(
    {
      provider: 'codex',
      account: 'daisy@example.com',
      host: 'this device',
      ownLogin,
      joined: false,
      inUse: false
    },
    t
  )
  expect(text).not.toContain('own login')
})
