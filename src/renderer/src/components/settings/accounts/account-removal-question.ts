// @protected-copy
import type { Translate } from '@/i18n/use-translate'
import type { AccountRemovalQuestion } from './account-row-more-menu'

/** What removing an account does, and what it leaves alone. */
export function accountRemovalQuestion(
  {
    provider,
    account,
    host,
    ownLogin,
    joined,
    inUse
  }: {
    provider: 'claude' | 'codex'
    account: string
    /** "this device", or the name of another computer. */
    host: string
    /** "This Mac's own login", at the start of a sentence and inside one. */
    ownLogin: { start: string; inside: string }
    joined: boolean
    /** Bloom's own sign-in is what runs now. */
    inUse: boolean
  },
  t: Translate
): AccountRemovalQuestion {
  const gone =
    provider === 'claude'
      ? t(
          'accounts.remove.claude',
          'Its sign-in is deleted from {{host}}. The account itself stays at Claude, and your chats stay.',
          { host }
        )
      : t(
          'accounts.remove.codex',
          'Its Codex folder is deleted from {{host}}, with its sign-in and MCP logins. The account itself stays at OpenAI.',
          { host }
        )
  const stays = joined
    ? t('accounts.remove.joined', '{{ownLogin}}, which is the same account, stays as it is.', {
        ownLogin: ownLogin.start
      })
    : null
  const then = inUse
    ? t('accounts.remove.then', 'The next {{agent}} you start uses {{ownLogin}}.', {
        agent: provider === 'claude' ? 'Claude' : 'Codex',
        ownLogin: ownLogin.inside
      })
    : null
  return {
    title: t('accounts.remove.title', 'Remove {{account}} from Bloom?', { account }),
    text: [gone, stays, then].filter(Boolean).join(' '),
    confirm: t('auto.components.settings.AccountsPane.699680a328', 'Remove account')
  }
}
