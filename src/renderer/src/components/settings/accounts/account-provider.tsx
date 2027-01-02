import { useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, UsersRound } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS } from '#shared/agent-accounts/automatic-switch-providers'
import { cn } from '@/lib/class-names'
import { Collapse } from '../../ui/collapse'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { useSettingsTargetReveal } from '../section-layout/settings-target-highlight'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import { isConfirmedSignedOut } from '../../status-bar/usage/usage-roster-row-state'
import { usePercentText } from '../../status-bar/usage/limits/use-percent-text'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { AccountSignInTransition } from './sign-in/AccountSignInTransition'
import { AccountUsageSummary } from './account-card-usage'
import {
  accountLimits,
  isUsedUp,
  useUsageClock
} from '../../status-bar/usage/limits/account-limits'
import { ProviderName, useAccountFilter } from './account-filter'
import { AccountActionPlace, accountActionPlace } from './account-action-telemetry'
import { ProviderDirectory } from './provider-directory-context'
export { useAccountFilter }

/** Whether a usage read found a login: numbers, or a failure other than finding nobody signed in.
 *  That finding is a settled read too, so its time says nothing. */
export function readingShowsLogin(limits: ProviderRateLimits | null | undefined): boolean {
  if (!limits) {
    return false
  }
  return (
    hasUsageData(limits) ||
    Boolean(limits.apiSpend) ||
    limits.status === 'ok' ||
    limits.status === 'error' ||
    // Turned off or skipped usage is unavailable without a reason.
    (limits.status === 'unavailable' && Boolean(limits.error) && !isConfirmedSignedOut(limits))
  )
}

/** Under a provider's name: the limit that is nearest to used up, or why there is none. */
function useProviderLine({
  limits = null,
  needsSignIn,
  failed,
  current
}: {
  limits?: ProviderRateLimits | null
  needsSignIn?: 'never' | 'again' | null
  failed: boolean
  current?: string | null
}): { text: string; usedUp?: boolean } | null {
  const t = useTranslate()
  const clock = useUsageClock(limits)
  const percentText = usePercentText()
  if (needsSignIn) {
    return {
      text:
        needsSignIn === 'never'
          ? t('accounts.directory.notSignedIn', 'Not signed in')
          : t('accounts.directory.needsSignIn', 'Needs a new sign-in')
    }
  }
  const read = (limits ? accountLimits(limits, clock, t).limits : []).filter(
    (limit) => limit.usedPercent !== null
  )
  const highest = read.reduce<(typeof read)[number] | null>(
    (most, limit) => (!most || (limit.usedPercent ?? 0) > (most.usedPercent ?? 0) ? limit : most),
    null
  )
  if (highest) {
    return isUsedUp(highest)
      ? {
          text: t('accounts.directory.usedUp', '{{limit}} used up', { limit: highest.label }),
          usedUp: true
        }
      : {
          text: t('accounts.directory.limitUsed', '{{limit}} {{percent}}', {
            limit: highest.label,
            percent: percentText(highest.usedPercent ?? 0)
          })
        }
  }
  if (failed || limits?.status === 'error') {
    return { text: t('accounts.directory.failed', 'Could not be read') }
  }
  return current ? { text: current } : null
}

/** How a provider without accounts is read; open while there is no number that speaks for itself. */
function UsageSource({
  open,
  children
}: {
  open: boolean
  children: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const [chosen, setChosen] = useState<boolean | null>(null)
  const reveal = useSettingsTargetReveal<HTMLDivElement>(() => setChosen(true))
  const shown = chosen ?? open
  return (
    <div ref={reveal} className="mt-2">
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setChosen(!shown)}
        className="flex min-h-7 items-center gap-1 rounded-md pr-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <ChevronRight
          className={cn(
            'size-3.5 motion-safe:transition-transform motion-safe:duration-200',
            shown && 'rotate-90'
          )}
          aria-hidden="true"
        />
        {t('accounts.directory.howRead', 'How Bloom reads this')}
      </button>
      <Collapse open={shown} keepMounted>
        <div className="pl-[1.125rem]">{children}</div>
      </Collapse>
    </div>
  )
}

/** One provider: its place in the left column, and its accounts in the right one. */
export function AccountProvider({
  id,
  name,
  title,
  current,
  count,
  matchedCount,
  limits,
  needsSignIn,
  failed = false,
  usageOnly = false,
  configured = !usageOnly,
  matches,
  description,
  action,
  refreshAction,
  headerAction,
  signIn,
  finishingSignIn,
  children
}: {
  id: string
  name: string
  title: ReactNode
  current?: string | null
  count?: number
  matchedCount?: number
  limits?: ProviderRateLimits | null
  /** The account in use has no sign-in at all, or one that no longer works. */
  needsSignIn?: 'never' | 'again' | null
  /** Its accounts could not be read. */
  failed?: boolean
  usageOnly?: boolean
  configured?: boolean
  matches?: boolean
  description?: ReactNode
  action?: ReactNode
  refreshAction?: ReactNode
  headerAction?: ReactNode
  signIn?: ReactNode
  finishingSignIn?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  const directory = useContext(ProviderDirectory)
  const { query, match } = useAccountFilter(name)
  const reveal = useSettingsTargetReveal<HTMLElement>(() => directory?.choose(id))
  const t = useTranslate()
  const line = useProviderLine({ limits, needsSignIn, failed, current })
  const setup = !configured && !readingShowsLogin(limits)
  const found = !query || Boolean(matchedCount) || (matches ?? match())
  const report = directory?.report
  useLayoutEffect(() => {
    report?.(id, { setup, found })
  }, [report, id, setup, found])
  useLayoutEffect(() => () => report?.(id, null), [report, id])
  if (!directory) {
    return (
      <SettingsGroup id={id} title={title} description={description} action={action}>
        {signIn}
        {children}
      </SettingsGroup>
    )
  }
  const shown = directory.shown === id
  const provider = AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS.find((entry) => id === `accounts-${entry}`)
  const aside = setup && !shown && !directory.searching
  const item = (
    <button
      type="button"
      data-provider-item={id}
      data-provider-setup={setup ? '' : undefined}
      aria-current={shown ? 'true' : undefined}
      hidden={!found}
      onClick={() => directory.choose(id)}
      className={cn(
        'block w-full min-w-0 rounded-lg px-2 py-1.5 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset aria-[current]:bg-worktree-sidebar-accent',
        !aside && '@max-[600px]/providers:w-auto @max-[600px]/providers:max-w-full'
      )}
    >
      <span
        className={cn(
          'block min-w-0 font-semibold [overflow-wrap:anywhere]',
          shown && 'text-worktree-sidebar-accent-foreground'
        )}
      >
        {title}
      </span>
      {line && !setup ? (
        <span
          className={cn(
            'block truncate pl-6 text-xs tabular-nums @max-[600px]/providers:sr-only',
            line.usedUp ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {line.text}
        </span>
      ) : null}
    </button>
  )
  const about =
    description || action ? (
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 pb-2 text-settings-detail text-muted-foreground">
        {description && <div className="min-w-0 flex-1 basis-60">{description}</div>}
        {action}
      </div>
    ) : null
  const readsUsage = usageOnly && !setup
  const panel = (
    <section
      ref={reveal}
      id={id}
      hidden={!shown}
      aria-label={name}
      data-settings-group-card=""
      data-provider-panel=""
      className="@container/panel scroll-mt-6 px-3 pt-2 pb-3"
    >
      <div className="mb-1 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="min-w-0 pl-2 text-[15px] leading-5 font-semibold">{title}</h3>
        {query && matchedCount !== undefined && count !== undefined ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
            <UsersRound className="size-3" aria-hidden="true" />
            <span aria-hidden>{`${matchedCount}/${count}`}</span>
            <span role="status" aria-atomic="true" className="sr-only">
              {`${name} · ${t('accounts.search.resultsStatus', '{{value0}} of {{value1}} accounts', { value0: matchedCount, value1: count })}`}
            </span>
          </span>
        ) : null}
        <AccountActionPlace value={accountActionPlace(provider, 'provider_row')}>
          <span className="ml-auto flex items-center gap-0.5">
            {directory.settings(id)}
            {refreshAction ?? directory.refresh(id)}
            {headerAction ?? directory.add(id)}
          </span>
        </AccountActionPlace>
      </div>
      <AccountSignInTransition
        form={signIn ?? directory.signIn(id)}
        open={shown}
        finishing={finishingSignIn}
      >
        <AccountActionPlace value={accountActionPlace(provider, 'account_row')}>
          <ProviderName value={name}>
            {readsUsage ? (
              <div className="px-2">
                <AccountUsageSummary limits={limits ?? null} />
                <p className="mt-2 text-xs text-muted-foreground">
                  {t(
                    'accounts.directory.onlyUsage',
                    'Bloom only shows what is used here; there is no account to switch.'
                  )}
                </p>
                <UsageSource open={directory.searching || !limits || !hasUsageData(limits)}>
                  {about}
                  {children}
                </UsageSource>
              </div>
            ) : (
              <div className={usageOnly ? 'px-2' : undefined}>
                {about}
                {children}
              </div>
            )}
          </ProviderName>
        </AccountActionPlace>
      </AccountSignInTransition>
    </section>
  )
  return (
    <>
      {!aside ? item : directory.others ? createPortal(item, directory.others) : null}
      {directory.panels ? createPortal(panel, directory.panels) : null}
    </>
  )
}
