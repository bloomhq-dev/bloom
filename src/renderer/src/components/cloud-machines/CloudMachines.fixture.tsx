import { defineFixture } from '../../component-fixtures/component-fixture'
import type {
  CloudJobState,
  CloudJobView,
  CloudMachineView,
  CloudProviderView,
  CloudView,
  WorkersOn
} from '#shared/cloud-machines/cloud-machines'
import { useAppStore } from '@/store'
import type { PublicKnownRuntimeEnvironment } from '#shared/remote-runtime/host-catalog/runtime-environments'
import type { Repo } from '#shared/repository/repo-types'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { SettingsInsetGroup } from '../bots/settings-view/BotSettingsRows'
import { CloudMachinesPane } from '../settings/cloud-machines/CloudMachinesPane'
import WorkspaceRunTargetCombobox from '../new-workspace/run-target/WorkspaceRunTargetCombobox'
import { BotWorkersOnRow } from './BotWorkersOnRow'
import { refreshCloud } from './use-cloud-machines'
import { CloudMachinesList } from './CloudMachinesList'
import { WorkersOnButton } from './WorkersOnButton'

const at = (hours: number, minutes: number): number => new Date().setHours(hours, minutes, 0, 0)

const INSTABOX: CloudProviderView = {
  id: 'instabox',
  name: 'InstaBox',
  untried: false,
  keyPage: 'https://dashboard.instabox.sh/api-keys',
  website: 'https://instabox.sh',
  connected: true,
  limits: { maxMachines: 10, maxPerMonth: 20 },
  account: {
    label: 'alex@example.com',
    plan: 'paid',
    planMachines: 100,
    claudeToken: true,
    claudeRefused: false
  },
  trouble: null,
  currency: 'USD',
  spent: 3.42
}
const REFUSED: CloudProviderView = {
  ...INSTABOX,
  account: {
    label: 'alex@example.com',
    plan: 'paid',
    planMachines: 100,
    claudeToken: true,
    claudeRefused: true
  }
}
const BOXD: CloudProviderView = {
  ...INSTABOX,
  id: 'boxd',
  name: 'boxd',
  untried: true,
  website: 'https://boxd.sh',
  connected: false,
  account: null,
  currency: null,
  spent: null
}

const job = (
  title: string,
  state: CloudJobState,
  rest: Partial<CloudJobView> = {}
): CloudJobView => ({
  id: title,
  provider: 'instabox',
  title,
  repoId: 'r',
  project: 'storefront',
  needsOk: false,
  agent: 'claude',
  state,
  step: null,
  createdAt: at(0, 1),
  changedAt: at(0, 1),
  branch: 'cloud/work-1a2b',
  home: null,
  machine: state === 'waiting' ? 'none' : 'awake',
  machineId: title,
  environmentId: null,
  workspaceId: null,
  dispatchId: null,
  taskId: title,
  why: null,
  spent: 0.04,
  ...rest
})

const TEN: CloudJobView[] = [
  job('Prices with two decimals', 'working'),
  job('Search by color', 'asks'),
  job('Faster product page', 'working'),
  job('Returns form', 'starting', { step: 'machine', spent: null }),
  job('Gift cards', 'starting', { step: 'agent', spent: null }),
  job('Translate the emails', 'done', { home: { commits: 3 }, branch: 'cloud/translate-9f21' }),
  job('Dark checkout', 'done', {
    machine: 'asleep',
    home: { commits: 1 },
    branch: 'cloud/dark-77c0'
  }),
  job('Move to the new payment API', 'failed', {
    why: 'Did not start, also the second time: no server has room for this machine.',
    machine: 'none',
    spent: null
  }),
  job('Product photos', 'waiting', { spent: null }),
  job('Stock warnings', 'waiting', { spent: null })
]
const LEFT: CloudMachineView = {
  provider: 'instabox',
  id: 'm_9',
  name: 'bloom-7f3a',
  state: 'asleep',
  since: null,
  spent: 0.01,
  title: null,
  jobId: null,
  environmentId: null
}

function answering(
  view: Partial<CloudView>,
  choice: { on: WorkersOn; nextOnly: boolean } = { on: 'instabox', nextOnly: false },
  agreed = false
): void {
  const results: Record<string, unknown> = {
    'cloudMachines.view': { providers: [INSTABOX, BOXD], jobs: [], machines: [], ...view },
    'cloudMachines.workersOn': choice,
    'cloudMachines.agreed': { agreed: agreed ? { envFiles: false } : null }
  }
  const answer = async ({ method }: { method: string }) => ({
    id: 'fixture',
    ok: true as const,
    result: results[method] ?? { done: true },
    _meta: { runtimeId: 'fixture' }
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the callers read only the result.
  window.api.runtime.call = answer as unknown as typeof window.api.runtime.call
}

const list = (view: Partial<CloudView>, width = 412) =>
  defineFixture({
    width,
    look: 'studio',
    setup: () => answering(view),
    render: () => (
      <div className="m-3 flex h-[440px] flex-col rounded-lg border border-border bg-popover">
        <CloudMachinesList active onLeave={() => {}} />
      </div>
    )
  })

export const ten = list({ jobs: TEN, machines: [LEFT] })
export const tenNarrow = list({ jobs: TEN, machines: [LEFT] }, 340)
export const nothing = list({})
export const keyTaken = list({
  jobs: TEN.slice(0, 2),
  providers: [
    {
      ...INSTABOX,
      account: null,
      spent: null,
      trouble: { kind: 'key', text: 'this API key does not exist' }
    }
  ]
})
export const tokenRefused = list({ jobs: TEN.slice(0, 2), providers: [REFUSED] })
export const askDelete = defineFixture({
  ...ten,
  interact: (frame) =>
    frame
      .querySelector<HTMLElement>('[data-cloud-row="Search by color"] button:last-child')
      ?.click()
})
export const askStop = defineFixture({
  ...ten,
  interact: (frame) => frame.querySelector<HTMLElement>('button')?.click()
})

const pane = (providers: CloudProviderView[], opens?: string) =>
  defineFixture({
    width: 760,
    look: 'studio',
    setup: () => answering({ providers, machines: [LEFT] }),
    render: () => (
      <div className="bg-background p-6">
        <ConfirmationDialogProvider>
          <CloudMachinesPane />
        </ConfirmationDialogProvider>
      </div>
    ),
    interact: async (frame) => {
      await new Promise((resolve) => setTimeout(resolve, 200))
      if (opens) {
        ;[...frame.querySelectorAll<HTMLElement>('button')]
          .find((button) => button.textContent === opens)
          ?.click()
      }
    }
  })

export const settingsNew = pane([{ ...INSTABOX, connected: false, account: null }, BOXD])
export const settingsFree = pane(
  [
    {
      ...INSTABOX,
      spent: 0,
      account: {
        label: 'alex@example.com',
        plan: 'free',
        planMachines: 1,
        claudeToken: false,
        claudeRefused: false
      }
    },
    BOXD
  ],
  'Set up'
)
export const settingsPaid = pane([INSTABOX, { ...BOXD, connected: true, currency: 'EUR' }])
export const settingsReplace = pane([INSTABOX], 'Replace')
export const settingsRefused = pane([REFUSED], 'Take it back')

const place = (view: Partial<CloudView>, choice?: { on: WorkersOn; nextOnly: boolean }) =>
  defineFixture({
    width: 460,
    look: 'studio',
    setup: () => answering(view, choice),
    render: () => (
      <div className="flex h-[420px] items-end p-4 text-2xs">
        <WorkersOnButton sessionId="s" defaultOpen />
      </div>
    )
  })
export const workersOn = place({})
const FREE: CloudProviderView = {
  ...INSTABOX,
  account: {
    label: 'alex@example.com',
    plan: 'free',
    planMachines: 1,
    claudeToken: true,
    claudeRefused: false
  }
}
const BOXD_ON: CloudProviderView = {
  ...BOXD,
  connected: true,
  currency: 'EUR',
  limits: { maxMachines: 5, maxPerMonth: 20 }
}
const servers = (count: number): void =>
  useAppStore.setState({
    runtimeEnvironments: ['north-1', 'north-2', 'studio', 'attic', 'office', 'garage', 'lab']
      .slice(0, count)
      .map(
        (name) =>
          ({
            id: name,
            name,
            createdAt: 1,
            updatedAt: 1,
            lastUsedAt: null,
            runtimeId: null,
            preferredEndpointId: '',
            endpoints: []
          }) satisfies PublicKnownRuntimeEnvironment
      )
  })
const withServers = (fixture: ReturnType<typeof place>, count: number) =>
  defineFixture({
    ...fixture,
    setup: () => {
      fixture.setup?.()
      servers(count)
    }
  })
export const placesOne = withServers(place({ providers: [FREE, BOXD] }), 2)
export const placesTwo = withServers(place({ providers: [INSTABOX, BOXD_ON] }), 2)
export const placesMany = withServers(place({ providers: [INSTABOX, BOXD_ON] }), 7)

const STOREFRONT: Repo = {
  id: 'r',
  path: '/Users/sam/storefront',
  displayName: 'storefront',
  badgeColor: '#888',
  addedAt: 1,
  upstream: { owner: 'sam-dev', repo: 'storefront' }
}

const runTarget = (providers: CloudProviderView[]) =>
  defineFixture({
    width: 420,
    look: 'studio',
    setup: () => {
      answering({ providers })
      void refreshCloud()
      useAppStore.setState({ repos: [STOREFRONT] })
    },
    render: () => (
      <div className="h-[460px] p-4">
        <WorkspaceRunTargetCombobox
          heading="Run on"
          hostOptions={[
            {
              id: 'mac',
              kind: 'ready',
              projectId: 'github:sam-dev/storefront',
              hostId: 'local',
              repoId: 'r',
              label: 'Local Mac',
              detail: 'storefront',
              path: '/Users/sam/storefront'
            },
            {
              id: 'rs',
              kind: 'ready',
              projectId: 'github:sam-dev/storefront',
              hostId: 'runtime:north-1',
              repoId: 'r2',
              label: 'north-1',
              detail: 'storefront',
              path: '/srv/storefront'
            },
            {
              id: 'needs-setup:ssh:devbox',
              kind: 'needs-setup',
              projectId: 'github:sam-dev/storefront',
              hostId: 'ssh:devbox',
              label: 'devbox',
              detail: 'Project location not set',
              isAvailable: true,
              attention: false,
              canSetLocation: true
            }
          ]}
          hostValue="mac"
          hostExecutionHostId="local"
          onHostChange={() => {}}
          recipes={providers.map(({ id, name }) => ({
            id: `sandbox-${id}`,
            name,
            create: 'bloom'
          }))}
          recipeValue={null}
          onRecipeChange={() => {}}
          onAddSshHost={() => {}}
          onManageHosts={() => {}}
          onSetLocation={() => {}}
        />
      </div>
    ),
    interact: async (frame) => {
      await new Promise((resolve) => setTimeout(resolve, 200))
      frame.querySelector<HTMLInputElement>('[aria-label="Run on"][role="combobox"]')?.focus()
    }
  })
export const runTargetOne = runTarget([FREE])
export const runTargetTwo = runTarget([INSTABOX, BOXD_ON])
export const runTargetNone = runTarget([])
export const workersWait = place({
  jobs: [job('Returns form', 'waiting', { needsOk: true })]
})
export const workersHere = place({}, { on: 'here', nextOnly: false })

export const botRow = defineFixture({
  width: 420,
  look: 'studio',
  setup: () => answering({}),
  render: () => (
    <div className="@container/settings-view h-[330px] p-4">
      <SettingsInsetGroup>
        <BotWorkersOnRow botId="b" />
      </SettingsInsetGroup>
    </div>
  ),
  interact: async (frame) => {
    await new Promise((resolve) => setTimeout(resolve, 200))
    frame.querySelector<HTMLElement>('button')?.click()
  }
})
