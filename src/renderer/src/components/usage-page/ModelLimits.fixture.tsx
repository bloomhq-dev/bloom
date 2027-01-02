// A model with a limit of its own, in the four places that show limits. Made-up numbers.
import type { ProviderRateLimits } from '#shared/agent-usage/rate-limits/rate-limit-types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { AccountSwitchRowItem } from '../status-bar/accounts/AccountSwitchRowItem'
import { AccountUsageList, LiveAccountUsage } from '../status-bar/accounts/AccountUsageList'
import { ProviderUsageHeader } from '../status-bar/accounts/ProviderUsageHeader'
import { ProviderSegment } from '../status-bar/usage/StatusBarProviderSegment'
import { UsageRosterPanel } from '../status-bar/usage/UsageRosterPanel'
import { MODEL_LIMITS, madeUpModelLimits } from './usage-page-made-up.test-fixture'
import { UsagePageView } from './UsagePage'

const noop = (): void => undefined

const page = (claude: ProviderRateLimits, width = 784) =>
  defineFixture({
    width,
    look: 'studio',
    store: { fetchStatsSummary: async () => undefined },
    render: () => (
      <div className="bg-background p-8 text-foreground">
        <UsagePageView
          computers={madeUpModelLimits(claude)}
          setReading={async () => undefined}
          period="now"
          setPeriod={noop}
        />
      </div>
    )
  })

function Menu({
  className,
  variant,
  children
}: {
  className: string
  variant?: 'picker'
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <DropdownMenu open modal={false}>
      <DropdownMenuTrigger asChild>
        <span className="sr-only">Usage</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className={className} variant={variant}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const small = (claude: ProviderRateLimits) =>
  defineFixture({
    width: 460,
    look: 'studio',
    render: () => (
      <div className="p-4">
        <Menu className="w-[420px]" variant="picker">
          <UsageRosterPanel
            providers={madeUpModelLimits(claude).flatMap(
              ({ answer }) => answer?.limits.map(({ reading }) => reading) ?? []
            )}
            statusBarUsageMode="compact"
            isRefreshing={false}
            onRefresh={noop}
            onOpenProvider={noop}
            onSignIn={noop}
            canSignIn={() => false}
            onManageAccounts={noop}
            onUsageDetails={noop}
          />
        </Menu>
      </div>
    )
  })

const accounts = (claude: ProviderRateLimits, width = 440) =>
  defineFixture({
    width,
    look: 'studio',
    render: () => (
      <div className="p-4">
        <Menu className="w-[392px] max-w-[calc(100vw-2rem)]">
          <ProviderUsageHeader p={claude} onRefresh={noop} isRefreshing={false} />
          <AccountUsageList readings={[claude]} display="used" listed>
            <AccountSwitchRowItem label="sam@example.com" detail="Personal (Ultra)" active>
              <LiveAccountUsage limits={claude} />
            </AccountSwitchRowItem>
            <AccountSwitchRowItem label="riley@example.com" detail="Acme (Max)" active={false}>
              <LiveAccountUsage limits={MODEL_LIMITS.weekAndModel} />
            </AccountSwitchRowItem>
          </AccountUsageList>
        </Menu>
      </div>
    )
  })

export const pageWeekOnly = page(MODEL_LIMITS.weekOnly)
export const pageWeekAndModel = page(MODEL_LIMITS.weekAndModel)
export const pageModelNearlyUsed = page(MODEL_LIMITS.modelNearlyUsed)
export const pageModelUsedUp = page(MODEL_LIMITS.modelUsedUp)
export const pageWeekUsedUp = page(MODEL_LIMITS.weekUsedUp)
export const pageTwoModels = page(MODEL_LIMITS.twoModels)
export const pageNarrow = page(MODEL_LIMITS.modelNearlyUsed, 400)
export const smallWeekOnly = small(MODEL_LIMITS.weekOnly)
export const smallWeekAndModel = small(MODEL_LIMITS.weekAndModel)
export const smallModelNearlyUsed = small(MODEL_LIMITS.modelNearlyUsed)
export const smallModelUsedUp = small(MODEL_LIMITS.modelUsedUp)
export const smallWeekUsedUp = small(MODEL_LIMITS.weekUsedUp)
export const accountsWeekAndModel = accounts(MODEL_LIMITS.weekAndModel)
export const accountsModelNearlyUsed = accounts(MODEL_LIMITS.modelNearlyUsed)
export const accountsWeekUsedUp = accounts(MODEL_LIMITS.weekUsedUp)
export const accountsNarrow = accounts(MODEL_LIMITS.modelNearlyUsed, 330)

/** From top to bottom: week only, week and model, model nearly used up, model used up, week used up. */
export const bar = defineFixture({
  width: 320,
  look: 'studio',
  render: () => (
    <div className="space-y-3 p-4">
      {(['weekOnly', 'weekAndModel', 'modelNearlyUsed', 'modelUsedUp', 'weekUsedUp'] as const).map(
        (name) => (
          <div
            key={name}
            className="flex items-center gap-6 rounded border border-border bg-card px-3 py-1.5 text-[11px] whitespace-nowrap"
          >
            <ProviderSegment p={MODEL_LIMITS[name]} display="used" mode="compact" />
            <ProviderSegment p={MODEL_LIMITS[name]} display="used" mode="compact" compact />
          </div>
        )
      )}
    </div>
  )
})
