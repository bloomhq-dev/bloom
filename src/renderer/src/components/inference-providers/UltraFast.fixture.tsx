// Ultra-fast marks with made-up accounts and a stand-in status: Settings, chat, Team and a worker.
import { useTranslate } from '@/i18n/use-translate'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubRunningTokens } from '@/component-fixtures/stub-running-tokens'
import { ProviderCard } from '@/components/settings/inference-providers/ProviderCard'
import type {
  ProviderAccountActions,
  ProviderAccountView,
  ProviderComputer
} from '@/components/settings/inference-providers/provider-account-view'
import { NativeChatSessionOptionPickers } from '@/components/native-chat/session/options/controls/NativeChatSessionOptionPickers'
import { AgentLaunchPickerTrigger } from '@/components/agent/AgentLaunchPickerTriggerLabel'
import { ProviderLogo } from '@/components/agent/icons/ProviderLogo'
import { BusyWorkerList } from '@/components/bots/work/busy/BusyWorkerList'
import { TeamCard, TeamRow, TeamSection } from '@/components/team/TeamParts'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import {
  inferenceProvider,
  FIREWORKS_NEXUS,
  rememberAccountNames
} from '#shared/inference-providers/inference-providers'
import type { ProviderAccountState } from '#shared/inference-providers/provider-accounts'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import { orderBusyWorkers, type BusyWorker } from '#shared/bots/work/busy-workers'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'

const LONG_ACCOUNT = 'Nexus account for the long release builds'
const ACCOUNT = 'fireworks-nexus--long01'
const MODEL = `${ACCOUNT}/deepseek-v4p1-flash-1214`
const NOW = Date.now()
const until = NOW + 2 * 60 * 60_000
const noop = async (): Promise<void> => undefined
const noopSync = (): void => undefined
const good = { state: 'good', version: '2.6.7', needed: '2.6.7' } as const

rememberAccountNames([
  { accountId: ACCOUNT, name: LONG_ACCOUNT },
  { accountId: 'fireworks-nexus--other1', name: 'Other' }
])

const accountState: ProviderAccountState = {
  accountId: ACCOUNT,
  providerId: 'fireworks-nexus',
  name: LONG_ACCOUNT,
  key: 'saved',
  health: { at: NOW, answer: 'good' },
  test: null,
  limits: null,
  ultraFastUntil: until
}

const computers: ProviderComputer[] = [
  {
    id: 'macbook',
    name: 'MacBook Pro',
    isHere: true,
    state: 'saved',
    openCode: good,
    account: accountState
  },
  {
    id: 'studio',
    name: 'Studio server',
    isHere: false,
    state: 'saved',
    openCode: good,
    account: accountState
  }
]

const accounts: ProviderAccountView[] = [{ id: ACCOUNT, name: LONG_ACCOUNT, computers }]

const actions: ProviderAccountActions = {
  save: noop,
  rename: noop,
  give: noop,
  takeOut: noop,
  test: noop,
  goOn: noop
}

function stubStatus(): void {
  const { runtime } = window.api
  const fallback = runtime.call
  const status = {
    canSeal: true,
    keys: [{ providerId: 'fireworks-nexus', key: 'saved' }],
    openCode: good,
    accounts: [accountState]
  }
  window.api.runtime.call = async (request: Parameters<typeof fallback>[0]) =>
    request.method === 'inferenceProviders.status'
      ? {
          id: 'fixture',
          ok: true,
          result: status,
          _meta: { runtimeId: 'fixture' }
        }
      : fallback(request)
}

function SettingsPage(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="bg-background p-8 text-foreground">
      <ProviderCard
        provider={FIREWORKS_NEXUS}
        accounts={accounts}
        blank={computers.map((computer) => ({ ...computer, state: 'none', account: null }))}
        actions={actions}
        wording={{ t, locale: 'en', now: NOW }}
      />
    </div>
  )
}

export const settings = defineFixture({
  look: 'studio',
  width: 784,
  render: () => <SettingsPage />
})

const SNAPSHOT: SessionOptionDescriptor[] = [
  {
    id: 'model',
    label: 'Model',
    category: 'model',
    transport: 'agent-session',
    settable: true,
    valueSource: 'applied',
    kind: {
      type: 'select',
      currentValue: MODEL,
      choices: [
        {
          value: MODEL,
          label: `Fireworks Nexus · ${LONG_ACCOUNT} — DeepSeek V4.1 Flash 1214`
        }
      ]
    }
  }
]

export const chat = defineFixture({
  look: 'studio',
  width: 520,
  setup: stubStatus,
  render: () => (
    <div className="native-chat-appearance flex min-h-[120px] items-end bg-background p-4">
      <NativeChatSessionOptionPickers
        surface={{
          getSnapshot: () => SNAPSHOT,
          subscribe: () => () => {},
          setOption: async () => ({ snapshot: SNAPSHOT }),
          invokeAction: async () => ({ snapshot: SNAPSHOT })
        }}
        isWorking={false}
        snapshot={SNAPSHOT}
      />
    </div>
  )
})

const nexus = inferenceProvider('fireworks-nexus')

export const team = defineFixture({
  look: 'studio',
  width: 760,
  setup: stubStatus,
  render: () => (
    <div className="@container/rail-page bg-background p-6">
      <DropdownMenu>
        <TeamSection title="Who does what">
          <TeamCard>
            {[
              ['Chats and bots', 'What you talk to. Counts for new chats'],
              ['Workers that build', 'As many at once as the chat asks for']
            ].map(([name, about]) => (
              <TeamRow
                key={name}
                control={
                  <AgentLaunchPickerTrigger
                    triggerRef={null}
                    chip={false}
                    triggerName={name}
                    onTypeahead={noopSync}
                    open={false}
                    settled
                    wide
                    icon={<ProviderLogo provider={nexus} size={14} />}
                    label="Fireworks Nexus — DeepSeek V4.1 Flash 1214"
                    detail="high"
                    ultraFastModel={MODEL}
                  />
                }
              >
                <div className="text-[13px] font-medium">{name}</div>
                <div className="text-xs text-muted-foreground">{about}</div>
              </TeamRow>
            ))}
          </TeamCard>
        </TeamSection>
      </DropdownMenu>
    </div>
  )
})

const worker: BusyWorker = {
  key: 'ultra',
  paneKey: chatPaneKey('ultra'),
  worktreeId: 'ultra',
  hostId: 'local',
  isOwn: false,
  title: 'Build the Ultra-fast drop mark',
  agent: 'opencode',
  model: MODEL,
  since: NOW - 12 * 60_000,
  heardAt: NOW
}
const bot = makeTestBot({ id: 'ultra', name: 'DEV · Ultra-fast' })

export const workerLine = defineFixture({
  look: 'studio',
  width: 392,
  setup: () => {
    stubStatus()
    stubRunningTokens({ ultra: 1_800_000 })
  },
  render: () => (
    <div className="bg-background p-4">
      <div className="w-[360px] rounded-md border border-floating-border bg-floating-surface p-3 text-xs text-popover-foreground">
        <BusyWorkerList bot={bot} workers={orderBusyWorkers([worker])} />
      </div>
    </div>
  )
})
