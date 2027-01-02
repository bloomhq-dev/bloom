import type { ComponentProps, ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { LoadingSpinner } from '../../ui/LoadingSpinner'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'

/** "Add account" at the end of a provider's head; a reason keeps it in view, but dead. */
export function AddAccountButton({
  provider,
  disabledReason,
  pending = false,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size'> & {
  provider: string
  disabledReason?: string
  pending?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const button = (
    <Button
      type="button"
      size="sm"
      variant="ghost-muted-inset"
      {...props}
      aria-label={t('accounts.directory.addProvider', 'Add {{provider}} account', { provider })}
      aria-disabled={disabledReason ? true : undefined}
      className="aria-disabled:cursor-default aria-disabled:opacity-60"
      onClick={disabledReason ? undefined : onClick}
    >
      {pending ? <LoadingSpinner className="size-3.5" /> : <Plus className="size-3.5" />}
      {t('accounts.directory.addAccount', 'Add account')}
    </Button>
  )
  return disabledReason ? (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {disabledReason}
      </TooltipContent>
    </Tooltip>
  ) : (
    button
  )
}

export function AddAccountDropdown({
  provider,
  disabledReason,
  pending,
  onOpenChange,
  children
}: {
  provider: string
  disabledReason?: string
  pending?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}): React.JSX.Element {
  if (disabledReason) {
    return (
      <AddAccountButton provider={provider} disabledReason={disabledReason} pending={pending} />
    )
  }
  return (
    <DropdownMenu modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <AddAccountButton provider={provider} pending={pending} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
