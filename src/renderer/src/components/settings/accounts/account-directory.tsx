import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, RefreshCw, Search, X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import { Button } from '../../ui/button'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { SettingsHostBadge, settingsHostSentenceName } from '../host-scope/SettingsHostBadge'
import { useIsNarrowerThan } from '../../rail-page/use-is-narrower-than'
import type { useRotatingAccounts } from './use-rotating-accounts'
import { useAddAccount } from './add-account'
import type { useAutomaticAccountSwitching } from './providers/AutomaticAccountSwitchingSetting'
import { AccountSwitchingBehavior } from './account-switching-behavior'
import { AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS } from '#shared/agent-accounts/automatic-switch-providers'
import { ProviderSettings } from './provider-settings-dialog'
import { AccountQuery } from './account-filter'
import { ACCOUNTS_SECTION_IDS } from './accounts-search'
import { ProviderDirectory } from './provider-directory-context'
import { SettingsPageLink } from './settings-page-link'
import { AccountRowActionButton } from './provider-account-list'
import { appStoreActions } from '@/store/actions'
import { CodexLoginLinkNotice } from './codex/CodexLoginLinkNotice'
import type { AccountsPaneSectionModel } from './accounts-pane-types'

const OTHERS = 'others'

type Reported = { setup: boolean; found: boolean }

/** The providers in the order of the page; one that is not named here comes last. */
const PAGE_ORDER = ['accounts-codex', 'accounts-claude', ACCOUNTS_SECTION_IDS.antigravity]

function firstFound(reported: ReadonlyMap<string, Reported>): string | null {
  const ids = [...reported].filter(([, { found }]) => found).map(([id]) => id)
  const rank = (id: string): number =>
    PAGE_ORDER.includes(id) ? PAGE_ORDER.indexOf(id) : PAGE_ORDER.length
  return ids.sort((a, b) => rank(a) - rank(b))[0] ?? null
}

export function AccountDirectory({
  model,
  children,
  location,
  automaticSwitching,
  rotates
}: {
  model: AccountsPaneSectionModel
  children: ReactNode
  location?: ReactNode
  automaticSwitching: ReturnType<typeof useAutomaticAccountSwitching>
  rotates: ReturnType<typeof useRotatingAccounts>
}) {
  const t = useTranslate()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  /** A provider, or the list of the ones without a sign-in. */
  const [chosen, setChosen] = useState<string>()
  const [reported, setReported] = useState<ReadonlyMap<string, Reported>>(() => new Map())
  const [panels, setPanels] = useState<HTMLElement | null>(null)
  const [others, setOthers] = useState<HTMLElement | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const narrow = useIsNarrowerThan(root, 600)
  const report = useCallback((id: string, state: Reported | null) => {
    setReported((current) => {
      const next = new Map(current)
      if (state) {
        next.set(id, state)
      } else {
        next.delete(id)
      }
      return next
    })
  }, [])
  const searchingSettings = Boolean(model.searchQuery.trim())
  const filter = searchingSettings ? '' : query.trim()
  const searching = searchingSettings || Boolean(filter)
  const start =
    model.visibleCodexAccounts.length || !model.visibleClaudeAccounts.length
      ? 'accounts-codex'
      : 'accounts-claude'
  const wanted = chosen === undefined || (searching && chosen === OTHERS) ? start : chosen
  const showsOthers = wanted === OTHERS
  const shown = showsOthers ? null : reported.get(wanted)?.found ? wanted : firstFound(reported)
  const setupCount = [...reported].filter(([id, { setup }]) => setup && id !== shown).length
  const choose = (id: string) => {
    const moved = !reported.get(id)?.found || reported.get(id)?.setup
    setChosen(id)
    if (!reported.get(id)?.found) {
      setQuery('')
    }
    if (moved) {
      // Its button moves to the left column, and the focus goes with it.
      requestAnimationFrame(() => {
        const item = root.current?.querySelector<HTMLElement>(`[data-provider-item="${id}"]`)
        if (item && (document.activeElement === document.body || !document.activeElement)) {
          item.focus({ preventScroll: true })
        }
      })
    }
  }
  const revealAddition = (id: string) => {
    if (model.searchQuery.trim()) {
      appStoreActions.setSettingsSearchQuery('')
    }
    setQuery('')
    setChosen(id)
    requestAnimationFrame(() =>
      document
        .getElementById(id)
        ?.querySelector('[data-account-sign-in]')
        ?.scrollIntoView({ block: 'nearest' })
    )
  }
  const codex = useAddAccount(model, 'codex', revealAddition)
  const claude = useAddAccount(model, 'claude', revealAddition)
  const codexForm =
    model.codexLoginUrl && !codex.pending ? (
      <CodexLoginLinkNotice url={model.codexLoginUrl} />
    ) : (
      codex.row
    )
  const signIn = (id: string) =>
    id === 'accounts-codex' ? codexForm : id === 'accounts-claude' ? claude.row : null
  const add = (id: string) =>
    id === 'accounts-codex' ? codex.button : id === 'accounts-claude' ? claude.button : null
  const signInNew = (provider: 'claude' | 'codex') =>
    provider === 'codex' ? codex.signInNew : claude.signInNew
  const settings = (id: string) => {
    const provider = AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS.find((entry) => id === `accounts-${entry}`)
    return provider ? (
      <ProviderSettings provider={provider} model={model} canRotate={rotates(provider)} />
    ) : null
  }
  const clear = () => {
    setQuery('')
    input.current?.focus()
  }
  const usage = model.usageActions
  const refreshBlocked = model.wslCapabilitiesLoading || model.accountRuntimeUnavailable
  const refresh = (id: string) => {
    const codexShown = id === 'accounts-codex'
    return usage && (codexShown || id === 'accounts-claude') ? (
      <AccountRowActionButton
        className="size-8"
        icon={<RefreshCw className="size-3.5" />}
        label={
          codexShown
            ? t('accounts.directory.refreshCodex', 'Read the Codex limits again')
            : t('accounts.directory.refreshClaude', 'Read the Claude limits again')
        }
        pending={codexShown ? usage.refreshingCodex : usage.refreshingClaude}
        disabled={refreshBlocked}
        onClick={codexShown ? usage.refreshCodex : usage.refreshClaude}
      />
    ) : null
  }
  const label = t('accounts.directory.search', 'Search all providers and accounts')
  return (
    <div
      ref={root}
      className="@container/providers space-y-4"
      role="group"
      aria-label={t('accounts.directory.selected', 'Current accounts')}
    >
      <div className="flex flex-wrap items-center gap-3 pb-2">
        <h2 className="mr-auto flex min-w-0 flex-wrap items-center gap-2 text-2xl font-semibold leading-tight">
          {t('accounts.directory.title', 'Accounts')}
          {model.isRemoteAccountScope && (
            <SettingsHostBadge
              hostName={model.remoteServerName}
              lines={[
                t(
                  'components.settings.accounts.hostBadgeShowing',
                  'Showing accounts from {{value0}}.',
                  {
                    value0: settingsHostSentenceName(model.remoteServerName, t)
                  }
                ),
                // A web client has no accounts of its own to keep.
                ...(isWebClientLocation()
                  ? []
                  : [
                      t(
                        'components.settings.accounts.hostBadgeLocalUnchanged',
                        'Accounts on this computer are unchanged.'
                      )
                    ])
              ]}
            />
          )}
        </h2>
        {!model.isRemoteAccountScope && model.accountRuntime.runtime === 'wsl' && (
          <span className="min-w-0 truncate text-settings-detail text-muted-foreground">
            {model.accountRuntime.label}
          </span>
        )}
      </div>
      {location}
      <AccountSwitchingBehavior
        model={model}
        automaticSwitching={automaticSwitching}
        rotates={rotates}
      />
      {codex.otherHostPrompt}
      {claude.otherHostPrompt}
      {!searchingSettings && (
        <div className="flex items-center gap-2">
          <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-input/30 pl-2.5 pr-1 text-muted-foreground focus-within:ring-2 focus-within:ring-ring/50">
            <Search className="size-3.5 shrink-0" />
            <ImeInput
              ref={input}
              placeholder={narrow ? t('accounts.directory.searchShort', 'Search accounts') : label}
              aria-label={label}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  event.stopPropagation()
                  clear()
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <AccountRowActionButton
                icon={<X />}
                label={t('accounts.search.clear', 'Clear search')}
                onClick={clear}
              />
            )}
          </div>
          {usage && (
            <AccountRowActionButton
              icon={<RefreshCw className="size-3.5" />}
              label={t('accounts.directory.refresh', 'Refresh Claude and Codex usage')}
              pending={usage.refreshingClaude || usage.refreshingCodex}
              disabled={refreshBlocked}
              onClick={() => {
                usage.refreshCodex()
                usage.refreshClaude()
              }}
            />
          )}
        </div>
      )}
      <AccountQuery value={filter}>
        <ProviderDirectory
          value={{
            shown,
            choose,
            searching,
            panels,
            others,
            report,
            settings,
            refresh,
            add,
            signInNew,
            signIn,
            revealAddition
          }}
        >
          <div
            hidden={searching && !shown}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border border-border bg-card shadow-xs @min-[600px]/providers:grid-cols-[13.25rem_minmax(0,1fr)]"
          >
            <nav
              aria-label={t('accounts.directory.providers', 'Providers')}
              className="flex min-w-0 flex-wrap gap-0.5 p-1.5 @min-[600px]/providers:flex-col @min-[600px]/providers:flex-nowrap"
            >
              {children}
              {setupCount > 0 && !searching ? (
                <button
                  type="button"
                  aria-current={showsOthers ? 'true' : undefined}
                  onClick={() => setChosen(OTHERS)}
                  className="flex min-h-8 items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset aria-[current]:bg-worktree-sidebar-accent aria-[current]:text-worktree-sidebar-accent-foreground"
                >
                  <span className="min-w-0 flex-1">
                    {t('accounts.directory.more', 'More providers')}
                  </span>
                  <span
                    className="text-xs tabular-nums"
                    aria-label={t('accounts.directory.moreCount', '{{count}} not signed in', {
                      count: setupCount
                    })}
                  >
                    {setupCount}
                  </span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </nav>
            <div className="min-w-0 border-t border-border @min-[600px]/providers:border-t-0 @min-[600px]/providers:border-l">
              <div ref={setPanels} className="contents" />
              <section
                hidden={!showsOthers}
                aria-label={t('accounts.directory.more', 'More providers')}
                className="p-3"
              >
                <h3 className="pl-2 text-[15px] leading-8 font-semibold">
                  {t('accounts.directory.more', 'More providers')}
                </h3>
                <p className="pb-1 pl-2 text-xs text-muted-foreground">
                  {t(
                    'accounts.directory.moreAbout',
                    'Bloom found no sign-in for these. Choose one to see how to sign in.'
                  )}
                </p>
                <div
                  ref={setOthers}
                  className="grid grid-cols-2 gap-0.5 @max-[340px]/providers:grid-cols-1"
                />
              </section>
            </div>
          </div>
          {filter && !shown && (
            <div
              role="status"
              className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground"
            >
              {t('accounts.search.noMatches', 'No accounts match “{{value0}}”', { value0: filter })}
              <Button variant="outline" size="toolbar" onClick={clear}>
                {t('accounts.search.clearButton', 'Clear')}
              </Button>
            </div>
          )}
        </ProviderDirectory>
      </AccountQuery>
      {searchingSettings ? null : (
        <SettingsPageLink
          pane="inference-providers"
          text={t(
            'accounts.directory.toProviders',
            'These are sign-ins with a subscription. Keys for OpenCode have a page of their own.'
          )}
          link={t('settings.providers.title', 'Providers')}
        />
      )}
    </div>
  )
}
