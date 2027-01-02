// Settings › Providers: two accounts of one provider and three computers, all made up.
import { useTranslate } from '@/i18n/use-translate'
import type {
  ProviderAccountState,
  ProviderAccountsStatus
} from '#shared/inference-providers/provider-accounts'
import { ROUTERPLUS } from '#shared/inference-providers/inference-providers'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { ProviderAccountView, ProviderComputer } from './provider-account-view'
import { ProviderCard } from './ProviderCard'
import { ProvidersView } from './ProvidersView'

const NOW = Date.UTC(2027, 0, 2, 12)
const minutes = (count: number): number => NOW - count * 60_000
const noop = async (): Promise<void> => undefined
const good = { state: 'good', version: '2.6.7', needed: '2.6.7' } as const
const MODEL = 'deepseek-v4.1-flash-1214'

const state = (more: Partial<ProviderAccountState>): ProviderAccountState => ({
  accountId: 'made-up',
  providerId: 'made-up',
  name: 'made-up',
  key: 'saved',
  health: { at: minutes(2), answer: 'good' },
  test: null,
  limits: null,
  ...more
})
const computer = (
  name: string,
  at: ProviderComputer['state'],
  account: ProviderAccountState | null = null,
  openCode: ProviderAccountsStatus['openCode'] | null = good
): ProviderComputer => ({
  id: name,
  name,
  isHere: name === 'MacBook Pro',
  state: at,
  openCode,
  account
})

const tested = (at: number, costUsd: number | null): ProviderAccountState['test'] => ({
  kind: 'answered',
  at,
  proof: 'confirmed',
  provider: 'RouterPlus',
  model: MODEL,
  costUsd
})
const blank = ['MacBook Pro', 'Studio server', 'Build server'].map((name) => computer(name, 'none'))

const ACCOUNTS: Readonly<Record<string, ProviderAccountView[]>> = {
  routerplus: [
    {
      id: 'routerplus--wrk001',
      name: 'Work',
      computers: [
        computer(
          'MacBook Pro',
          'saved',
          state({
            test: tested(minutes(5), 0.000021),
            limits: {
              at: minutes(2),
              limits: [{ left: 37.2, of: 50, unit: 'usd', resetsAt: null }]
            }
          })
        ),
        computer('Studio server', 'saved', state({ test: tested(minutes(5), 0.000023) })),
        computer('Build server', 'saved', state({ health: null }), {
          state: 'missing',
          version: null,
          needed: '2.6.7'
        })
      ]
    },
    {
      id: 'routerplus--own001',
      name: 'Private',
      computers: [
        computer('MacBook Pro', 'saved', state({})),
        computer('Studio server', 'none'),
        computer('Build server', 'none')
      ]
    }
  ],
  relace: [
    {
      id: 'relace',
      name: 'Main',
      computers: [
        computer('MacBook Pro', 'saved', state({}), {
          state: 'old',
          version: '1.19.6',
          needed: '2.6.7'
        }),
        computer(
          'Studio server',
          'saved',
          state({
            test: {
              kind: 'answered',
              at: minutes(9),
              proof: 'not-reported',
              provider: null,
              model: null,
              costUsd: 0.000012
            }
          })
        ),
        computer('Build server', 'away', null, null)
      ]
    }
  ]
}

function Page({ accounts }: { accounts: typeof ACCOUNTS }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="bg-background p-8 text-foreground">
      <ProvidersView
        accountsOf={(id) => accounts[id] ?? []}
        blank={blank}
        actions={actions}
        wording={{ t, locale: 'en', now: NOW }}
      />
    </div>
  )
}
const page = (accounts: typeof ACCOUNTS, width = 784) =>
  defineFixture({ look: 'studio', width, render: () => <Page accounts={accounts} /> })

export const saved = page(ACCOUNTS)
export const firstTime = page({})
export const narrow = page(ACCOUNTS, 420)

const actions = {
  save: noop,
  rename: noop,
  give: noop,
  takeOut: noop,
  test: noop,
  goOn: noop
}

const STOPPED: ProviderAccountView[] = [
  {
    id: 'routerplus--wrk001',
    name: 'Work',
    computers: [
      computer('MacBook Pro', 'saved', state({ stopped: { unproven: true } })),
      computer('Studio server', 'saved', state({ test: tested(minutes(5), 0.000023) }))
    ]
  }
]

function OneProvider({ accounts }: { accounts: ProviderAccountView[] }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="bg-background p-8 pb-40 text-foreground">
      <ProviderCard
        provider={ROUTERPLUS}
        accounts={accounts}
        blank={blank}
        actions={actions}
        wording={{ t, locale: 'en', now: NOW }}
      />
    </div>
  )
}
const one = (press?: string, accounts = ACCOUNTS.routerplus) =>
  defineFixture({
    look: 'studio',
    width: 784,
    render: () => <OneProvider accounts={accounts} />,
    ...(press
      ? {
          interact: (frame: HTMLElement) =>
            [...frame.querySelectorAll('button')]
              .find(({ textContent }) => textContent?.startsWith(press))
              ?.click()
        }
      : {})
  })

export const twoAccounts = one('Private')
export const addAccount = one('Add account')
export const testAsks = one('Test on all')
export const stoppedUnproven = one('Go on anyway', STOPPED)
