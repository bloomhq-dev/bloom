import { useContext, useId, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Info,
  Link,
  LogIn,
  MoreHorizontal,
  Pencil,
  RedoDot,
  Trash2
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useTrackAccountAction } from './account-action-telemetry'
import { Button } from '../../ui/button'
import { LoadingSpinner } from '../../ui/LoadingSpinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '../../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { Popover, PopoverAnchor, PopoverContent } from '../../ui/popover'
import { AccountCardDetails, AccountOrderMovesContext } from './account-card-menu-context'

export type AccountRemovalQuestion = { title: string; text: string; confirm: string }

/** Asked beside the row it is about. */
function RemovalQuestion({
  question,
  onCancel,
  onConfirm
}: {
  question: AccountRemovalQuestion
  onCancel: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const titleId = useId()
  const textId = useId()
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      aria-describedby={textId}
      className="flex w-72 max-w-full flex-col gap-3 p-3"
    >
      <div className="flex flex-col gap-1">
        <h4 id={titleId} className="text-sm leading-snug font-semibold wrap-anywhere">
          {question.title}
        </h4>
        <p id={textId} className="text-xs text-muted-foreground wrap-anywhere">
          {question.text}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button autoFocus type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('auto.components.settings.AccountsPane.dbb9626ed1', 'Cancel')}
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={onConfirm}>
          {question.confirm}
        </Button>
      </div>
    </div>
  )
}

export function AccountRowMoreMenu({
  accountLabel,
  rename,
  signInAgain,
  copySignInLink,
  pause,
  remove,
  t = translate
}: {
  accountLabel: string
  rename?: {
    disabled: boolean
    pending: boolean
    onRename: () => void
  }
  signInAgain?: {
    label: string
    disabled: boolean
    pending?: boolean
    onSignInAgain: () => void
  }
  copySignInLink?: {
    disabled: boolean
    onCopyLink: () => void
  }
  pause?: {
    paused: boolean
    disabled: boolean
    onToggle: () => void
  }
  remove?: {
    label: string
    disabled: boolean
    /** Asked first, in a small window beside the row. */
    question?: AccountRemovalQuestion
    onRemove: () => void
  }
  t?: Translate
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const trackAction = useTrackAccountAction()
  const details = useContext(AccountCardDetails)
  const order = useContext(AccountOrderMovesContext)
  const [beside, setBeside] = useState<'details' | 'remove' | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // Runs once the menu is gone, in place of giving the focus back to its button.
  const afterCloseRef = useRef<(() => void) | null>(null)

  if (!rename && !signInAgain && !copySignInLink && !pause && !remove && !details && !order) {
    return null
  }

  const allDisabled =
    (!rename || rename.disabled || rename.pending) &&
    (!signInAgain || signInAgain.disabled || signInAgain.pending) &&
    (!copySignInLink || copySignInLink.disabled) &&
    (!pause || pause.disabled) &&
    (!remove || remove.disabled) &&
    (!order || order.disabled) &&
    !details
  const hasUpper = Boolean(rename || signInAgain || copySignInLink)
  const hasMiddle = Boolean(pause || order)

  const menu = (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          afterCloseRef.current = null
        }
        setOpen(nextOpen)
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              ref={trigger}
              type="button"
              variant="ghost-muted-inset"
              size="icon-toolbar"
              disabled={allDisabled}
              aria-label={t('accounts.rowMenu.moreActionsFor', 'More actions for {{label}}', {
                label: accountLabel
              })}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        {!open && (
          <TooltipContent side="top" sideOffset={4}>
            {t('accounts.rowMenu.moreActions', 'More actions')}
          </TooltipContent>
        )}
      </Tooltip>
      <DropdownMenuContent
        align="end"
        onClick={(event) => event.stopPropagation()}
        onCloseAutoFocus={(event) => {
          const next = afterCloseRef.current
          if (next) {
            afterCloseRef.current = null
            event.preventDefault()
            next()
          }
        }}
      >
        {rename ? (
          <DropdownMenuItem
            disabled={rename.disabled || rename.pending}
            onSelect={() => {
              afterCloseRef.current = () => {}
              rename.onRename()
            }}
          >
            <Pencil className="size-3.5" />
            {t('accounts.rename.action', 'Rename')}
          </DropdownMenuItem>
        ) : null}
        {signInAgain ? (
          <DropdownMenuItem
            disabled={signInAgain.disabled || signInAgain.pending}
            onSelect={() => {
              trackAction('sign_in_again', 'menu')
              signInAgain.onSignInAgain()
            }}
          >
            {signInAgain.pending ? (
              <LoadingSpinner className="size-3.5" />
            ) : (
              <LogIn className="size-3.5" />
            )}
            {signInAgain.label}
          </DropdownMenuItem>
        ) : null}
        {copySignInLink ? (
          <DropdownMenuItem
            disabled={copySignInLink.disabled}
            onSelect={() => {
              trackAction('sign_in_again', 'menu')
              copySignInLink.onCopyLink()
            }}
          >
            <Link className="size-3.5" />
            {t('accounts.claude.copySignInLink', 'Copy sign-in link instead')}
          </DropdownMenuItem>
        ) : null}
        {hasUpper && hasMiddle ? <DropdownMenuSeparator /> : null}
        {pause ? (
          <DropdownMenuItem
            disabled={pause.disabled}
            onSelect={() => {
              trackAction(pause.paused ? 'resume' : 'pause', 'menu')
              pause.onToggle()
            }}
          >
            <RedoDot className="size-3.5" />
            {pause.paused
              ? t('accounts.pause.resumeSwitching', 'Resume automatic switching')
              : t('accounts.pause.pauseSwitching', 'Pause from automatic switching')}
          </DropdownMenuItem>
        ) : null}
        {order ? (
          <>
            <DropdownMenuItem disabled={!order.moveUp || order.disabled} onSelect={order.moveUp}>
              <ArrowUp className="size-3.5" />
              {t('accounts.order.moveUp', 'Move up')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!order.moveDown || order.disabled}
              onSelect={order.moveDown}
            >
              <ArrowDown className="size-3.5" />
              {t('accounts.order.moveDown', 'Move down')}
            </DropdownMenuItem>
          </>
        ) : null}
        {(hasUpper || hasMiddle) && (details || remove) ? <DropdownMenuSeparator /> : null}
        {details ? (
          <DropdownMenuItem
            onSelect={() => {
              afterCloseRef.current = () => setBeside('details')
            }}
          >
            <Info className="size-3.5" />
            {t('accounts.directory.details', 'Details')}
          </DropdownMenuItem>
        ) : null}
        {remove ? (
          <DropdownMenuItem
            variant="destructive"
            disabled={remove.disabled}
            onSelect={() => {
              if (remove.question) {
                afterCloseRef.current = () => setBeside('remove')
              } else {
                remove.onRemove()
              }
            }}
          >
            <Trash2 className="size-3.5" />
            {remove.label}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const close = (): void => setBeside(null)
  return (
    <Popover open={beside !== null} onOpenChange={(next) => !next && close()}>
      <PopoverAnchor asChild>
        <span className="inline-flex">{menu}</span>
      </PopoverAnchor>
      <PopoverContent
        tone="panel"
        align="end"
        collisionPadding={8}
        aria-label={beside === 'remove' ? remove?.question?.title : details?.identity}
        className="w-auto max-w-[calc(100vw-1rem)]"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!document.activeElement || document.activeElement === document.body) {
            trigger.current?.focus({ preventScroll: true })
          }
        }}
      >
        {beside === 'remove' && remove?.question ? (
          <RemovalQuestion
            question={remove.question}
            onCancel={close}
            onConfirm={() => {
              close()
              remove.onRemove()
            }}
          />
        ) : (
          <div className="scrollbar-sleek max-h-[var(--radix-popover-content-available-height)] w-80 max-w-full space-y-3 overflow-y-auto p-4 text-xs [overflow-wrap:anywhere]">
            <div className="font-medium">{details?.identity}</div>
            {details?.content}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
