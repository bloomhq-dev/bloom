import { useMemo, type ReactNode } from 'react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { Badge } from '../../ui/badge'
import { LoadingSpinner } from '../../ui/LoadingSpinner'
import { useTrackAccountAction } from './account-action-telemetry'
import { AccountCardDetails } from './account-card-menu-context'
import { AccountProblemText, type AccountProblem } from './account-problem'
import { AccountRowMoreMenu } from './account-row-more-menu'
import { joinAccountDetails } from './scope/accounts-pane-runtime'

const NO_FACTS: readonly string[] = []

/** A small tag after an account card's name, such as the runtime it belongs to. */
export function AccountCardTag({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <Badge variant="accountRuntimeTag" className="max-w-32 shrink-0">
      <span className="truncate">{children}</span>
    </Badge>
  )
}

/** Stands in for account cards while there are none to show, such as no saved accounts yet. */
export function AccountCardPlaceholder({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="px-2 py-3 text-xs text-muted-foreground">{children}</div>
}

/** The filled circle of the account in use; an empty one puts its account in use. */
function AccountRadio({
  identity,
  active,
  disabled,
  onSelect
}: {
  identity: string
  active: boolean
  disabled: boolean
  onSelect?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const trackAction = useTrackAccountAction()
  const blocked = disabled || (!active && !onSelect)
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-disabled={blocked || undefined}
      aria-label={
        active
          ? t('accounts.card.inUseFor', '{{account}}, in use', { account: identity })
          : t('accounts.card.use', 'Use {{account}}', { account: identity })
      }
      data-account-card-primary=""
      data-account-switch={active ? undefined : ''}
      onClick={() => {
        if (!active && !blocked) {
          trackAction('switch')
          onSelect?.()
        }
      }}
      className="group/radio grid size-7 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:cursor-default"
    >
      <span
        className={cn(
          'grid size-4 place-items-center rounded-full border-[1.5px]',
          active ? 'border-primary' : 'border-muted-foreground/80',
          !active && !blocked && 'group-hover/radio:border-primary',
          !active && !onSelect && 'border-dashed'
        )}
      >
        {active ? <span className="size-2 rounded-full bg-primary" /> : null}
      </span>
    </button>
  )
}

function CardDetails({
  problem,
  notes,
  info
}: {
  problem?: AccountProblem | null
  notes?: readonly (string | null | undefined)[]
  info?: ReactNode
}): React.JSX.Element {
  return (
    <>
      {problem ? <AccountProblemText {...problem} className="w-auto p-0" /> : null}
      {notes?.filter(Boolean).map((note) => (
        <p key={note} className="text-muted-foreground">
          {note}
        </p>
      ))}
      {info}
    </>
  )
}

export function AccountCard({
  accountId,
  title,
  label,
  orderHandle,
  tags,
  active = false,
  paused = false,
  next = false,
  editing = false,
  renaming = false,
  problem,
  facts = NO_FACTS,
  factsDiffer = false,
  email,
  ownLogin,
  detail,
  notes,
  info,
  usage,
  action,
  menu,
  onSelect,
  selecting = false,
  selectDisabled = false
}: {
  accountId?: string
  title: ReactNode
  label?: string
  orderHandle?: ReactNode
  tags?: ReactNode
  active?: boolean
  paused?: boolean
  /** Automatic switching goes here when the account in use is used up. */
  next?: boolean
  editing?: boolean
  renaming?: boolean
  problem?: AccountProblem | null
  /** Plan and organisation, under its name. */
  facts?: readonly string[]
  /** Another row has the same name, so the facts tell them apart. */
  factsDiffer?: boolean
  /** The email of an account shown by another name. */
  email?: string | null
  /** What this row has to do with the computer's own login. */
  ownLogin?: ReactNode
  /** A sentence under the name, such as what a switch does. */
  detail?: ReactNode
  /** Facts about the account that only its details show. */
  notes?: readonly (string | null | undefined)[]
  info?: ReactNode
  usage?: ReactNode
  /** The one thing to do about this row; it stands where "In use" would. */
  action?: ReactNode
  menu?: ReactNode
  onSelect?: () => void
  selecting?: boolean
  selectDisabled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const plainTitle = typeof title === 'string' ? title : null
  const identity = label ?? plainTitle ?? ''
  const spokenName = plainTitle
    ? joinAccountDetails([plainTitle, factsDiffer ? facts.join(', ') : null])
    : identity
  const inUse = t('accounts.card.inUse', 'In use')
  const selectable = active || Boolean(onSelect) || accountId !== undefined
  const details = useMemo(
    () =>
      info || problem || notes?.some(Boolean)
        ? { identity, content: <CardDetails problem={problem} notes={notes} info={info} /> }
        : null,
    [identity, info, notes, problem]
  )
  const state = selecting ? (
    <span className="flex items-center gap-1.5">
      <LoadingSpinner className="size-3" />
      {t('accounts.card.switching', 'Switching…')}
    </span>
  ) : action ? (
    action
  ) : active ? (
    <span className="font-semibold text-worktree-sidebar-accent-foreground">{inUse}</span>
  ) : next ? (
    t('accounts.card.nextInLine', 'Next in line')
  ) : paused ? (
    t('accounts.card.paused', 'Paused')
  ) : null
  const pausedWords = !paused
    ? null
    : active
      ? t('accounts.card.pausedInUse', 'paused: automatic switching does not come back to it')
      : t('accounts.card.pausedSkips', 'automatic switching skips it')
  const words = [...facts, ...(email ? [email] : [])]
  return (
    <AccountCardDetails.Provider value={details}>
      <div
        data-account-card=""
        data-saved-account={accountId}
        data-settings-row=""
        data-current={active || undefined}
        data-paused={paused || undefined}
        className={cn(
          'group/account-card relative grid min-w-0 gap-x-1.5 rounded-[10px] py-1.5 pr-1.5 pl-1 data-[current]:bg-worktree-sidebar-accent',
          selectable
            ? 'grid-cols-[1.75rem_minmax(0,1fr)_1.75rem]'
            : 'grid-cols-[minmax(0,1fr)_auto] pl-2.5'
        )}
      >
        <span role="status" className="sr-only">
          {active ? `${inUse} · ${identity}` : null}
        </span>
        {selectable ? (
          <div className="flex flex-col items-center">
            <AccountRadio
              identity={spokenName}
              active={active}
              disabled={selectDisabled || selecting || editing}
              onSelect={onSelect}
            />
            {orderHandle}
          </div>
        ) : null}
        <div className="min-w-0 pt-1 pb-1">
          <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span
              data-account-card-primary={selectable ? undefined : ''}
              tabIndex={selectable ? undefined : -1}
              className={cn(
                'min-w-0 text-[13px] leading-5 font-medium outline-none [overflow-wrap:anywhere]',
                renaming && 'opacity-60'
              )}
            >
              {title}
            </span>
            {renaming && !editing ? <LoadingSpinner className="size-3" /> : null}
            {tags}
            {state ? (
              <span className="-my-1 ml-auto flex shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
                {state}
              </span>
            ) : null}
          </div>
          {words.length > 0 || ownLogin || pausedWords ? (
            <p className="text-xs leading-[1.45] text-muted-foreground [overflow-wrap:anywhere]">
              {words.length > 0 ? (
                <span className={factsDiffer ? 'font-medium text-foreground' : undefined}>
                  {words.join(' · ')}
                </span>
              ) : null}
              {ownLogin ? (
                <>
                  {words.length > 0 ? ' · ' : null}
                  {ownLogin}
                </>
              ) : null}
              {pausedWords ? `${words.length > 0 || ownLogin ? ' · ' : ''}${pausedWords}` : null}
            </p>
          ) : null}
          {detail ? (
            <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</div>
          ) : null}
          {usage ? <div className="mt-1.5 empty:hidden">{usage}</div> : null}
        </div>
        <div className="flex justify-end">
          {menu ?? (details ? <AccountRowMoreMenu accountLabel={identity} t={t} /> : null)}
        </div>
      </div>
    </AccountCardDetails.Provider>
  )
}
