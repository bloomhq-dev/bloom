import { toast } from 'sonner'
import { INLINE_ACTION_CLASS_NAMES } from '@/components/ui/sonner'
import { translate } from '@/i18n/i18n'
import type { OwnLoginTwin } from '#shared/agent-accounts/own-login-twin'
import {
  accountSentenceName,
  type NamedAccountRow
} from '../../provider-accounts/account-sentence-names'

type Provider = 'claude' | 'codex'

const AGENT = { claude: 'Claude', codex: 'Codex' } as const

/** One notice per provider: a newer switch takes the place of the Undo before it. */
const noticeId = (provider: Provider): string => `account-notice:${provider}`

export function showSwitchedNotice({
  provider,
  account,
  description,
  onUndo
}: {
  provider: Provider
  /** The account in use now; null for the computer's own login. */
  account: string | null
  description?: string
  onUndo?: () => void
}): void {
  const agent = AGENT[provider]
  toast.info(
    account
      ? translate('accounts.notice.switched', '{{agent}} now uses {{account}}.', { agent, account })
      : translate('accounts.notice.switchedOwn', "{{agent}} now uses the computer's own login.", {
          agent
        }),
    {
      id: noticeId(provider),
      description,
      duration: 10_000,
      classNames: INLINE_ACTION_CLASS_NAMES,
      action: onUndo && {
        label: translate('accounts.notice.undo', 'Undo'),
        onClick: onUndo
      }
    }
  )
}

/** What one sign-in added, in words that do not promise more than it did. */
export function addedNoticeText(
  provider: Provider,
  {
    addedId,
    activeAccountId,
    rows,
    ownLogin
  }: {
    addedId: string
    activeAccountId: string | null
    rows: readonly NamedAccountRow[]
    ownLogin: OwnLoginTwin
  }
): string | null {
  const account = accountSentenceName(rows, addedId)
  if (!account) {
    return null
  }
  if (activeAccountId === addedId) {
    return translate(
      'accounts.notice.addedInUse',
      '{{agent}} is signed in as {{account}} and in use.',
      {
        agent: AGENT[provider],
        account
      }
    )
  }
  if (ownLogin.kind === 'same' && ownLogin.accountId === addedId) {
    return activeAccountId === null
      ? translate(
          'accounts.notice.takesPartOnceUsed',
          'Bloom now has a sign-in of its own for {{account}}. It stays one row. Choose "Use Bloom\'s sign-in" there to let it take part now.',
          { account }
        )
      : translate(
          'accounts.notice.takesPart',
          '{{account}} can now take part in automatic switching. It stays one row.',
          { account }
        )
  }
  return translate('accounts.notice.added', '{{account}} is added. Choose it to use it.', {
    account
  })
}

export function showAddedNotice(provider: Provider, text: string): void {
  toast.info(text, { id: noticeId(provider), duration: 8000 })
}

export function showAlreadyHereNotice(
  provider: Provider,
  text: string,
  onAddAnother?: () => void
): void {
  toast.info(text, {
    id: noticeId(provider),
    description: translate(
      'accounts.notice.addAnotherHow',
      'To add another one, sign out of {{agent}} in your browser first, then add again.',
      { agent: AGENT[provider] }
    ),
    duration: 15_000,
    classNames: INLINE_ACTION_CLASS_NAMES,
    action: onAddAnother && {
      label: translate('accounts.notice.addAnother', 'Add another'),
      onClick: onAddAnother
    }
  })
}
