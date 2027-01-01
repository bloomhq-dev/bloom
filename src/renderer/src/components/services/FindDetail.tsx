// One thing on the page Find: what it may do, who made it, how it signs in, and the choice per bot.
import { useState, type ReactNode, type Ref } from 'react'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import type { BotAppsStep } from '@/components/bots/apps/BotAppsCatalog'
import { openPluginsFromShortcut } from '@/components/app-rail/open-plugins-shortcut'
import {
  useBotConnectorState,
  type BotConnector
} from '@/components/bots/connectors/bot-connectors'
import { manageConnectors } from '@/components/bots/connectors/bot-connector-descriptions'
import { useConnectorSetup } from '@/components/bots/connectors/ConnectorSetupDialogs'
import { LazyAddConnectorDialog } from '@/components/bots/create/lazy-bot-dialogs'
import { useBotHostLabel } from '@/components/bots/hosts/use-bot-host-label'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { requestPluginPreview } from '@/store/plugins/navigation/plugin-preview-request'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Bot } from '#shared/bot-types'
import { maySetUpBotTools } from '#shared/bot-tools'
import { botMcpAppUrl } from '#shared/bots/connectors/bot-mcp-apps'
import type { ServiceToolKind, ServiceToolView } from '#shared/bots/services/bot-services'
import { FindSign } from './FindSign'
import type { FindItem } from './find-items'
import { ServiceLevelRow, type ChangeServices } from './ServiceLevelRow'
import type { ServiceAtBot } from './services-groups'
import { keyOfBot, type BotServicesRead } from './services-reads'

const PICTURE = 'size-6 rounded-md text-xs'
const hostOf = (address: string): string =>
  URL.canParse(address) ? new URL(address).host : address

function Part({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section className="pt-4">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="mt-1 flex flex-col gap-1 text-[13px] wrap-anywhere">{children}</div>
    </section>
  )
}

/** A bot that does not have it, or has it under rules of its own. */
function BotLine({
  bot,
  note,
  children
}: {
  bot: Bot
  note?: string
  children?: ReactNode
}): React.JSX.Element {
  const computer = useBotHostLabel(bot.hostId)
  return (
    <div className="flex min-h-10 items-center gap-3 py-1.5">
      <BotAvatar bot={bot} className={PICTURE} />
      <span className="min-w-0 flex-1 text-[13px] wrap-anywhere">
        {bot.name}
        {computer ? <span className="text-muted-foreground"> {computer}</span> : null}
        {note ? <span className="block text-xs text-muted-foreground">{note}</span> : null}
      </span>
      {children}
    </div>
  )
}

function ServiceAtBotRow({
  each: { read, service },
  change
}: {
  each: ServiceAtBot
  change: ChangeServices
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const computer = useBotHostLabel(read.bot.hostId)
  return (
    <ServiceLevelRow
      picture={<BotAvatar bot={read.bot} className={PICTURE} />}
      name={read.bot.name}
      note={computer}
      stacked
      {...{ bot: read.bot, service, change, open, setOpen }}
    />
  )
}

/** Google and the chat apps: each has a setup and rules of its own on the bot. */
function ConnectorAtBot({
  bot,
  connector
}: {
  bot: Bot
  connector: BotConnector
}): React.JSX.Element {
  const t = useTranslate()
  const state = useBotConnectorState(bot)
  const setup = useConnectorSetup(bot)
  const added = state.added(connector)
  return (
    <BotLine
      bot={bot}
      note={added ? t('services.find.ownRules', 'Connected, with rules of its own') : undefined}
    >
      {added ? (
        <Button variant="outline" size="toolbar" onClick={() => manageConnectors(bot)}>
          {t('services.connections.open', 'Open')}
        </Button>
      ) : state.available(connector) && maySetUpBotTools(bot) ? (
        <Button variant="outline" size="toolbar" onClick={() => setup.start(connector.id)}>
          {t('services.find.connect', 'Connect')}
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">
          {t('services.find.notHere', 'Not possible here')}
        </span>
      )}
      {setup.dialogs}
    </BotLine>
  )
}

function addStep(item: FindItem): BotAppsStep | null {
  return item.kind !== 'service' || item.from === 'composio'
    ? null
    : item.from === 'app'
      ? { kind: 'mcp', app: item.app }
      : { kind: 'custom' }
}

function ServiceBots({
  item,
  reads,
  change
}: {
  item: Extract<FindItem, { kind: 'service' }>
  reads: readonly BotServicesRead[]
  change: ChangeServices
}): React.JSX.Element {
  const t = useTranslate()
  const [adding, setAdding] = useState<Bot | null>(null)
  const step = addStep(item)
  return (
    <div className="divide-y divide-border">
      {reads.map((read) => {
        const { bot, state, view } = read
        const key = keyOfBot(bot)
        if (item.from === 'connector') {
          return <ConnectorAtBot key={key} bot={bot} connector={item.connector} />
        }
        const here = item.at.filter((each) => keyOfBot(each.read.bot) === key)
        if (here.length > 0) {
          return here.map((each) => (
            <ServiceAtBotRow key={`${key} ${each.service.key}`} each={each} change={change} />
          ))
        }
        return (
          <BotLine
            key={key}
            bot={bot}
            note={
              state === 'reading'
                ? t('common.loading', 'Loading…')
                : state === 'old'
                  ? t('services.find.old', 'The Bloom there is older and does not know this yet')
                  : view
                    ? undefined
                    : t('services.find.unread', 'Could not be read now')
            }
          >
            {view && maySetUpBotTools(bot) ? (
              <Button
                variant="outline"
                size="toolbar"
                aria-label={t('services.find.addTo', 'Add {{service}} to {{bot}}', {
                  service: item.name,
                  bot: bot.name
                })}
                onClick={() => setAdding(bot)}
              >
                {t('services.find.add', 'Add')}
              </Button>
            ) : null}
          </BotLine>
        )
      })}
      {adding ? (
        <LazyAddConnectorDialog
          bot={adding}
          open
          only={step ?? undefined}
          onOpenChange={(open) => !open && setAdding(null)}
          onAdd={() => setAdding(null)}
        />
      ) : null}
    </div>
  )
}

/** Counted at the bot that knows most of its tools. */
function ToolLines({ at }: { at: readonly ServiceAtBot[] }): React.JSX.Element {
  const t = useTranslate()
  const tools = at.reduce<readonly ServiceToolView[]>(
    (most, { service }) =>
      (service.tools?.length ?? 0) > most.length ? (service.tools ?? []) : most,
    []
  )
  const count = (kind: ServiceToolKind): number => tools.filter((tool) => tool.kind === kind).length
  const lines: [number, string][] = [
    [
      count('look'),
      t('services.find.may.look', 'Look things up: {{value}}', { value: count('look') })
    ],
    [
      count('change'),
      t('services.find.may.change', 'Change or send: {{value}}. Ask me first waits for your yes', {
        value: count('change')
      })
    ],
    [
      count('delete'),
      t('services.find.may.delete', 'Delete: {{value}}, always asks', { value: count('delete') })
    ],
    [
      count('any'),
      t('services.find.may.any', 'Do anything it is told: {{value}}', { value: count('any') })
    ]
  ]
  return tools.length === 0 ? (
    <p className="text-muted-foreground">
      {t('services.find.may.unknown', 'Its tools show here once a bot has used it.')}
    </p>
  ) : (
    <ul>
      {lines
        .filter(([many]) => many > 0)
        .map(([, words]) => (
          <li key={words}>{words}</li>
        ))}
    </ul>
  )
}

function useServiceFacts(item: Extract<FindItem, { kind: 'service' }>): {
  maker: string
  signIn: string
} {
  const t = useTranslate()
  const { name } = item
  const notChecked = t('services.find.maker.own', 'Not checked by Bloom. You gave its address.')
  const first = 'at' in item ? item.at[0] : undefined
  const own = item.from === 'own'
  const program = own && !/^https?:/i.test(item.detail)
  const maker =
    item.from === 'app'
      ? t(
          'services.find.maker.app',
          '{{name}} itself, at {{host}}. Bloom talks to it directly, with nobody between.',
          { name, host: hostOf(botMcpAppUrl(item.app)) }
        )
      : item.from === 'connector'
        ? t('services.find.maker.connector', 'Built into Bloom.')
        : item.from === 'composio'
          ? t(
              'services.find.maker.composio',
              'Composio, a company that stands between Bloom and those apps.'
            )
          : program
            ? t(
                'services.find.maker.program',
                'Not checked by Bloom. A program on the computer of the bot: {{detail}}',
                { detail: item.detail }
              )
            : own
              ? first?.service.source === 'host'
                ? t(
                    'services.find.maker.host',
                    'Not checked by Bloom. It is at {{host}}, from the list of its computer.',
                    { host: hostOf(item.detail) }
                  )
                : t('services.find.maker.at', 'Not checked by Bloom. You added it, at {{host}}.', {
                    host: hostOf(item.detail)
                  })
              : notChecked
  const signIn =
    item.from === 'app'
      ? item.app.signIn === 'none'
        ? t('services.find.signIn.none', 'It needs no sign-in.')
        : t(
            'services.find.signIn.browser',
            'On the page of {{name}}, in your browser. Bloom keeps the sign-in on the computer of the bot and does not give it to the bot.',
            { name }
          )
      : item.from === 'connector'
        ? t('services.find.signIn.connector', 'Its own setup asks for what it needs.')
        : item.from === 'composio'
          ? t(
              'services.find.signIn.composio',
              'With a key of your Composio account. Composio keeps the sign-ins of the apps.'
            )
          : program
            ? t('services.find.signIn.program', 'The program does that itself.')
            : t('services.find.signIn.own', 'Bloom asks for a sign-in if the service wants one.')
  return { maker, signIn }
}

function ServiceFacts({
  item
}: {
  item: Extract<FindItem, { kind: 'service' }>
}): React.JSX.Element {
  const t = useTranslate()
  const { maker, signIn } = useServiceFacts(item)
  return (
    <>
      <Part title={t('services.find.may.title', 'What it may do')}>
        {item.from === 'connector' ? (
          <p>{item.line}</p>
        ) : item.from === 'address' ? (
          <p>{t('services.find.may.address', 'You see its tools once a bot has used it.')}</p>
        ) : (
          <ToolLines at={item.at} />
        )}
      </Part>
      <Part title={t('services.find.maker.title', 'Who made it')}>
        <p>{maker}</p>
      </Part>
      <Part title={t('services.find.signIn.title', 'How it signs in')}>
        <p>{signIn}</p>
      </Part>
    </>
  )
}

function SkillFacts({ item }: { item: Extract<FindItem, { kind: 'skill' }> }): React.JSX.Element {
  const t = useTranslate()
  const { skill, bots } = item
  const canOpen = useAppStoreKey('settings', (settings) => settings?.skillsPageAvailable === true)
  return (
    <>
      <Part title={t('services.find.may.title', 'What it may do')}>
        <p>
          {t(
            'services.find.skillMay',
            'It tells an agent how to do something, sometimes with a script. It opens no service and needs no sign-in.'
          )}
        </p>
      </Part>
      <Part title={t('services.find.maker.title', 'Who made it')}>
        <p>
          {skill.source.sourceKind === 'bundled'
            ? t('services.find.skillBundled', 'It comes with Bloom or with the agent.')
            : skill.source.pluginName
              ? t('services.find.skillPlugin', 'It comes with the plugin {{plugin}}.', {
                  plugin: skill.source.pluginName
                })
              : t(
                  'services.find.skillFolder',
                  'Bloom does not know. It is in the folder {{path}}',
                  {
                    path: skill.source.directoryPath
                  }
                )}
        </p>
      </Part>
      <Part title={t('services.find.for', 'For')}>
        <p>
          {bots.length > 0
            ? t('services.find.skillBots', '{{bots}}, because their agent reads that folder.', {
                bots: bots.join(', ')
              })
            : t('services.find.skillNobody', 'No bot: none has an agent that reads that folder.')}
        </p>
        <p className="text-muted-foreground">
          {t('services.find.noChoice', 'Bloom has no choice per bot for this yet.')}
        </p>
        {canOpen ? (
          <Button
            variant="outline"
            size="toolbar"
            className="mt-1 self-start"
            onClick={() => appStoreActions.openSkillsPage()}
          >
            {t('services.find.openSkills', 'Open Skills')}
          </Button>
        ) : null}
      </Part>
    </>
  )
}

function PluginFacts({ item }: { item: Extract<FindItem, { kind: 'plugin' }> }): React.JSX.Element {
  const t = useTranslate()
  const { installed, listing, publisher, official } = item.plugin
  const capabilities = installed?.capabilities ?? []
  return (
    <>
      <Part title={t('services.find.may.title', 'What it may do')}>
        {capabilities.length > 0 ? (
          <ul>
            {capabilities.map(({ kind, description }) => (
              <li key={`${kind} ${description}`}>{description}</li>
            ))}
          </ul>
        ) : (
          <p>
            {installed
              ? t('services.find.pluginNothing', 'It asks for no access.')
              : t('services.find.pluginAsks', 'You see what it asks for before you install it.')}
          </p>
        )}
      </Part>
      <Part title={t('services.find.maker.title', 'Who made it')}>
        <p>
          {publisher ?? t('services.find.unknown', 'Unknown')}
          {official ? null : (
            <span className="text-muted-foreground">
              {' '}
              {t('services.find.notChecked', 'Not checked by Bloom.')}
            </span>
          )}
        </p>
      </Part>
      <Part title={t('services.find.for', 'For')}>
        <p>
          {t(
            'services.find.pluginFor',
            'The whole app, not one bot. A service it brings gets its own tile here, with the choice per bot.'
          )}
        </p>
        <Button
          variant="outline"
          size="toolbar"
          className="mt-1 self-start"
          onClick={() => {
            if (listing) {
              requestPluginPreview({
                marketplaceSourceId: listing.marketplaceSourceId,
                pluginKey: listing.pluginKey
              })
            }
            openPluginsFromShortcut()
          }}
        >
          {t('services.find.openPlugins', 'Open in Plugins')}
        </Button>
      </Part>
    </>
  )
}

export function FindDetail({
  item,
  reads,
  change,
  close,
  ref
}: {
  item: FindItem
  reads: readonly BotServicesRead[]
  change: ChangeServices
  close: () => void
  ref: Ref<HTMLElement>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={item.name}
      className="scrollbar-sleek p-4 outline-none @min-[48rem]/rail-page:sticky @min-[48rem]/rail-page:top-14 @min-[48rem]/rail-page:max-h-[calc(100vh-11rem)] @min-[48rem]/rail-page:overflow-y-auto"
    >
      <div className="flex items-start gap-3">
        <FindSign item={item} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold wrap-anywhere">{item.name}</h2>
          <p className="line-clamp-4 text-xs text-muted-foreground wrap-anywhere">{item.line}</p>
        </div>
        <Button variant="link" size="inlineText" className="text-xs" onClick={close}>
          {t('services.find.close', 'Close')}
        </Button>
      </div>
      {item.kind === 'service' ? (
        <>
          <ServiceFacts item={item} />
          <Part title={t('services.find.for', 'For')}>
            <ServiceBots key={item.id} {...{ item, reads, change }} />
          </Part>
        </>
      ) : item.kind === 'skill' ? (
        <SkillFacts item={item} />
      ) : (
        <PluginFacts item={item} />
      )}
    </aside>
  )
}
