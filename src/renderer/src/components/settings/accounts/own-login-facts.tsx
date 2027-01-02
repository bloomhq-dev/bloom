import { useContext } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { useTrackAccountAction } from './account-action-telemetry'
import { AccountLink } from './account-link'
import { ProviderDirectory } from './provider-directory-context'

type Provider = 'claude' | 'codex'

/** On a saved account that is also the computer's own login. */
export function JoinedOwnLoginFacts({
  ownLogin,
  inUse,
  identity,
  disabled,
  onUseSaved
}: {
  /** "this Mac's own login" */
  ownLogin: string
  /** The own login is what runs now, not Bloom's sign-in for the same account. */
  inUse: boolean
  identity: string
  disabled: boolean
  onUseSaved?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const also = t('accounts.ownLogin.also', 'also {{ownLogin}}', { ownLogin })
  if (!inUse || !onUseSaved) {
    return <>{also}</>
  }
  const label = t('accounts.ownLogin.useSaved', "Use Bloom's sign-in")
  return (
    <>
      {t(
        'accounts.ownLogin.inUseThrough',
        'in use through {{ownLogin}}, which automatic switching skips.',
        { ownLogin }
      )}{' '}
      <AccountLink disabled={disabled} aria-label={`${label} · ${identity}`} onClick={onUseSaved}>
        {label}
      </AccountLink>
    </>
  )
}

/** On the row of an own login that Bloom has no sign-in for. */
export function OwnLoginFacts({
  provider,
  ownLogin,
  identity,
  signedIn,
  maybeSaved,
  canTakePart
}: {
  provider: Provider
  /** "This Mac's own login" */
  ownLogin: string
  identity: string
  signedIn: boolean
  /** A saved row has the same address, and the subscription of one of them is not known. */
  maybeSaved: boolean
  canTakePart: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const directory = useContext(ProviderDirectory)
  const trackAction = useTrackAccountAction()
  const signIn = directory?.signInNew(provider)
  const label = t('accounts.ownLogin.takePart', 'Let it take part')
  return (
    <>
      {signedIn
        ? t('accounts.ownLogin.skipped', '{{ownLogin}}. Automatic switching skips it.', {
            ownLogin
          })
        : ownLogin}
      {maybeSaved ? (
        <>
          {' '}
          {t(
            'accounts.ownLogin.maybe',
            'It may be the same account as the saved one with this address; Bloom cannot see which subscription it is.'
          )}
        </>
      ) : null}
      {canTakePart && signIn ? (
        <>
          {' '}
          <AccountLink
            disabled={signIn.disabled}
            aria-label={`${label} · ${identity}`}
            onClick={() => {
              trackAction('add_cli_login')
              signIn.start({ takePart: true })
            }}
          >
            {label}
          </AccountLink>
        </>
      ) : null}
    </>
  )
}

/** Where the computer has no login at all: signs in, and puts that account in use. */
export function NoOwnLoginButton({
  provider,
  identity
}: {
  provider: Provider
  identity: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const directory = useContext(ProviderDirectory)
  const trackAction = useTrackAccountAction()
  const signIn = directory?.signInNew(provider)
  const label =
    provider === 'codex'
      ? t('accounts.directory.signInCodex', 'Sign in with Codex')
      : t('accounts.directory.signInClaude', 'Sign in with Claude')
  return signIn ? (
    <Button
      type="button"
      size="toolbar"
      disabled={signIn.disabled}
      aria-label={`${label} · ${identity}`}
      onClick={() => {
        trackAction('sign_in_again')
        signIn.start()
      }}
    >
      {label}
    </Button>
  ) : null
}
