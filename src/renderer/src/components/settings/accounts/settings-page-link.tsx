import { appStoreActions } from '@/store/actions'
import type { SettingsNavTarget } from '../navigation/settings-navigation-types'
import { AccountLink } from './account-link'

/** A quiet line under a page that says what its sibling page is for. */
export function SettingsPageLink({
  pane,
  text,
  link
}: {
  pane: SettingsNavTarget
  text: string
  link: string
}): React.JSX.Element {
  return (
    <p className="text-xs text-muted-foreground">
      {text}{' '}
      <AccountLink
        onClick={() => {
          appStoreActions.openSettingsTarget({ pane, repoId: null })
          appStoreActions.openSettingsPage()
        }}
      >
        {link}
      </AccountLink>
    </p>
  )
}
