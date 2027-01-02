import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

/** On a row in use through the computer's own login, which automatic switching skips. */
export function UseSavedSignInAction({
  account,
  disabled,
  onUse
}: {
  account: string
  disabled: boolean
  onUse: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('accounts.ownLogin.useSaved', "Use Bloom's sign-in")
  return (
    <DropdownMenuItem
      asChild
      disabled={disabled}
      variant="account-row-action"
      onSelect={(event) => {
        event.preventDefault()
        onUse()
      }}
    >
      <Button
        type="button"
        variant="theme-accent-link"
        size="xs"
        className="-ml-2.5"
        disabled={disabled}
        aria-label={`${label}: ${account}`}
      >
        {label}
      </Button>
    </DropdownMenuItem>
  )
}
