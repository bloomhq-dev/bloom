// Services: what each bot may do with each service, kept by the gate on the bot's own computer.
import { useState, type ReactNode } from 'react'
import { ChevronDown, Plus, UserRound } from 'lucide-react'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import { BotToolLogo } from '@/components/bots/apps/BotToolLogo'
import { botAgentLabel } from '@/components/bots/core/bot-presentation'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { useBotHostLabel } from '@/components/bots/hosts/use-bot-host-label'
import { RailPage, RailPageBody, RailPageScroll } from '@/components/rail-page/RailPage'
import { RailPageHeader, RailPageSecondaryButton } from '@/components/rail-page/RailPageHeader'
import { Button } from '@/components/ui/button'
import { PageBackButton } from '@/components/ui/page-back-button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useBots } from '@/lib/bot-catalog'
import { sharedBotHostOf } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import type { Bot } from '#shared/bot-types'
import { ServicesDevices, ServicesMayNot, useServicesDevices } from './ServicesDevices'
import { FindPage } from './FindPage'
import { ServiceBotDetails } from './ServiceBotDetails'
import { ServicesLately } from './ServicesLately'
import { ServiceLevelRow, type ChangeServices } from './ServiceLevelRow'
import { ServiceQuestionCard } from './ServiceQuestionCard'
import { isUsed, offTools, servicesByName } from './services-groups'
import {
  keyOfBot,
  ownerAgentKey,
  useServicesReads,
  type BotServicesRead,
  type OwnerNames
} from './services-reads'
import { levelWords } from './services-words'

const PICTURE = 'size-6 rounded-md text-xs'

/** The words of the page for where a bot runs; this computer is not named twice. */
function useComputerName(bot: Bot): string {
  const t = useTranslate()
  return useBotHostLabel(bot.hostId) ?? t('services.thisComputer', 'this computer')
}

function Fold({
  picture,
  name,
  line,
  open,
  toggle,
  children
}: {
  picture: ReactNode
  name: string
  line: ReactNode
  open: boolean
  toggle: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-13.5 w-full items-center gap-3 px-3.5 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={toggle}
      >
        <span className="flex w-6 shrink-0 justify-center">{picture}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground wrap-anywhere">{line}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-3 shrink-0 text-muted-foreground transition-transform duration-[260ms] ease-out motion-reduce:transition-none',
            !open && '-rotate-90'
          )}
        />
      </button>
      {open ? <div className="pr-3.5 pb-2.5 pl-12.5">{children}</div> : null}
    </section>
  )
}

type Folds = { isOpen: (key: string) => boolean; toggle: (key: string) => void }
type Parts = { change: ChangeServices; folds: Folds }
/** Opens Find; for one bot, which then stands first there. */
type Find = (bot: Bot | null) => void

function BotRow({
  read,
  service,
  detail,
  change,
  folds
}: Parts & {
  read: BotServicesRead
  service: Parameters<typeof ServiceLevelRow>[0]['service']
  detail: string
}): React.JSX.Element {
  const { bot } = read
  const computer = useBotHostLabel(bot.hostId)
  const key = `tools ${keyOfBot(bot)} ${service.key}`
  return (
    <ServiceLevelRow
      picture={<BotAvatar bot={bot} className={PICTURE} />}
      name={bot.name}
      note={[computer, service.detail === detail ? null : service.detail]
        .filter(Boolean)
        .join(', ')}
      bot={bot}
      service={service}
      change={change}
      open={folds.isOpen(key)}
      setOpen={() => folds.toggle(key)}
    />
  )
}

function ByService({ reads, change, folds }: Parts & { reads: readonly BotServicesRead[] }) {
  const t = useTranslate()
  return servicesByName(reads).map((group) => {
    const key = `service ${group.name}`
    const used = group.at.filter(({ service }) => isUsed(service))
    return (
      <Fold
        key={key}
        picture={<BotToolLogo name={group.name} detail={group.detail} size="sm" />}
        name={group.name}
        line={
          used.length > 0
            ? used
                .map(({ read, service }) => `${read.bot.name}: ${levelWords(service.level, t)}`)
                .join(' · ')
            : t('services.nobody', 'No bot uses it.')
        }
        open={folds.isOpen(key)}
        toggle={() => folds.toggle(key)}
      >
        <div className="divide-y divide-border">
          {group.at.map(({ read, service }) => (
            <BotRow
              key={`${keyOfBot(read.bot)} ${service.key}`}
              {...{ read, service, change, folds }}
              detail={group.detail}
            />
          ))}
        </div>
      </Fold>
    )
  })
}

function BotFold({
  read,
  names,
  change,
  folds,
  find
}: Parts & {
  read: BotServicesRead
  names: OwnerNames | undefined
  find: Find
}): React.JSX.Element {
  const t = useTranslate()
  const { bot, state, view } = read
  const computer = useComputerName(bot)
  const key = `bot ${keyOfBot(bot)}`
  const used = view?.services.filter(isUsed) ?? []
  const line =
    state === 'reading'
      ? t('common.loading', 'Loading…')
      : state === 'old'
        ? t(
            'services.old',
            'Keeps what it has: the Bloom on {{computer}} is older and does not know this choice yet.',
            { computer }
          )
        : state === 'failed' || !view
          ? t('services.failed', 'What it has could not be read from {{computer}} now.', {
              computer
            })
          : [
              ...used.map((service) => `${service.name}: ${levelWords(service.level, t)}`),
              ...(view.owner.on
                ? [
                    t('services.owner.short', 'What your own {{agent}} has', {
                      agent: botAgentLabel(bot.agent)
                    })
                  ]
                : [])
            ].join(' · ') || t('services.newBot', 'Uses nothing until you choose.')
  return (
    <Fold
      picture={<BotAvatar bot={bot} className={PICTURE} />}
      name={bot.name}
      line={line}
      open={folds.isOpen(key)}
      toggle={() => folds.toggle(key)}
    >
      {view ? (
        <>
          <div className="divide-y divide-border">
            {view.services.map((service) => {
              const tools = `tools ${keyOfBot(bot)} ${service.key}`
              return (
                <ServiceLevelRow
                  key={service.key}
                  picture={<BotToolLogo name={service.name} detail={service.detail} size="sm" />}
                  name={service.name}
                  bot={bot}
                  service={service}
                  change={change}
                  open={folds.isOpen(tools)}
                  setOpen={() => folds.toggle(tools)}
                />
              )
            })}
          </div>
          <div className="flex items-center justify-between gap-3 py-2 text-xs text-muted-foreground">
            <span>
              {view.chosen
                ? null
                : t(
                    'services.beforeText',
                    '{{bot}} was here before this choice and keeps all it has. What you change here changes only that.',
                    { bot: bot.name }
                  )}
            </span>
            <Button variant="outline" size="toolbar" className="shrink-0" onClick={() => find(bot)}>
              {t('services.add', 'Add a service')}
            </Button>
          </div>
          <ServiceBotDetails read={read} computer={computer} names={names} change={change} />
        </>
      ) : null}
    </Fold>
  )
}

/** What needs the owner, first and in amber: questions, then tools that are off. */
function Waits({
  reads,
  change,
  look
}: {
  reads: readonly BotServicesRead[]
  change: ChangeServices
  look: (read: BotServicesRead, service: string, tools: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const questions = reads.flatMap((read) =>
    (read.view?.questions ?? []).map((question) => ({ bot: read.bot, question }))
  )
  const off = reads.flatMap((read) =>
    (read.view?.services ?? []).flatMap((service) =>
      offTools(service).length > 0 ? [{ read, service, tools: offTools(service) }] : []
    )
  )
  return questions.length + off.length === 0 ? null : (
    <div className="flex flex-col gap-2 pt-4">
      {questions.map(({ bot, question }) => (
        <ServiceQuestionCard
          key={question.id}
          botName={bot.name}
          question={question}
          answer={(answer) => change(bot, { do: 'answer', id: question.id, answer })}
          className="max-w-160"
        />
      ))}
      {off.map(({ read, service, tools }) => (
        <div
          key={`${keyOfBot(read.bot)} ${service.key}`}
          className="flex items-center gap-3 rounded-lg border border-border bg-agent-question/9 px-3.5 py-2"
        >
          <AgentQuestionIcon className="size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium wrap-anywhere">
              {t('services.changed.title', '{{service}} changed what its tools say they do', {
                service: service.name
              })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'services.changed.text',
                'Off for {{bot}} until you look: {{tools}}. The others go on.',
                {
                  bot: read.bot.name,
                  tools: tools.map(({ name, title }) => title ?? name).join(', ')
                }
              )}
            </p>
          </div>
          <Button
            variant="outline"
            size="toolbar"
            onClick={() => look(read, service.name, service.key)}
          >
            {t('services.changed.look', 'Look at the change')}
          </Button>
        </div>
      ))}
    </div>
  )
}

const ownBots = (bots: readonly Bot[]): readonly Bot[] => {
  const own = bots.filter((bot) => sharedBotHostOf(bot.hostId) === null)
  return own.length === bots.length ? bots : own
}

function ServicesPageBody({
  reads,
  ownerNames,
  change,
  devices,
  find
}: ReturnType<typeof useServicesReads> & {
  devices: ReturnType<typeof useServicesDevices>
  find: Find
}): React.JSX.Element {
  const t = useTranslate()
  const [by, setBy] = useState<'service' | 'bot'>('service')
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const folds: Folds = {
    isOpen: (key) => open.has(key),
    toggle: (key) =>
      setOpen((now) => {
        const next = new Set(now)
        if (!next.delete(key)) {
          next.add(key)
        }
        return next
      })
  }
  const isReading = reads.some(({ state }) => state === 'reading')
  const hasServices = reads.some(({ view }) => (view?.services.length ?? 0) > 0)
  const withOwner = reads.filter(({ view }) => view?.owner.on)
  const showBots = (): void => setBy('bot')
  return (
    <div className="pb-8">
      <ServicesMayNot byHost={devices.byHost} />
      <Waits
        reads={reads}
        change={change}
        look={(read, service, key) => {
          setBy('service')
          setOpen(
            (now) => new Set([...now, `service ${service}`, `tools ${keyOfBot(read.bot)} ${key}`])
          )
        }}
      />
      <div className="flex items-center justify-between gap-3 pt-4">
        <ToggleGroup
          type="single"
          variant="segmented-pill"
          value={by}
          aria-label={t('services.order', 'Order')}
          onValueChange={(next) => (next === 'service' || next === 'bot') && setBy(next)}
        >
          <ToggleGroupItem value="service" className="h-6">
            {t('services.byService', 'By service')}
          </ToggleGroupItem>
          <ToggleGroupItem value="bot" className="h-6">
            {t('services.byBot', 'By bot')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border">
        {by === 'bot' ? (
          reads.map((read) => (
            <BotFold
              key={keyOfBot(read.bot)}
              read={read}
              names={ownerNames[ownerAgentKey(read.bot)]}
              {...{ change, folds, find }}
            />
          ))
        ) : hasServices ? (
          <ByService {...{ reads, change, folds }} />
        ) : null}
        {by === 'bot' ? null : isReading && !hasServices ? (
          <p className="px-3.5 py-3 text-[13px] text-muted-foreground">
            {t('common.loading', 'Loading…')}
          </p>
        ) : hasServices ? null : (
          <p className="px-3.5 py-3 text-[13px] text-muted-foreground">
            {t('services.none', 'No bot has a service of its own yet.')}
          </p>
        )}
        {by === 'service' && withOwner.length > 0 ? (
          <div className="flex items-center gap-3 px-3.5 py-2">
            <span className="flex w-6 shrink-0 justify-center">
              <UserRound aria-hidden className="size-4.5 text-muted-foreground" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">
                {t(
                  'services.owner.group',
                  'What you set up in your own Claude, Codex or other agent'
                )}
              </p>
              <p className="text-xs text-muted-foreground wrap-anywhere">
                {t(
                  'services.owner.groupText',
                  '{{bots}} also get this, outside the choices above.',
                  {
                    bots: withOwner.map(({ bot }) => bot.name).join(', ')
                  }
                )}
              </p>
            </div>
            <Button variant="outline" size="toolbar" className="shrink-0" onClick={showBots}>
              {t('services.owner.show', 'Show by bot')}
            </Button>
          </div>
        ) : null}
      </div>
      <p className="pt-2.5 text-xs text-muted-foreground">
        {t(
          'services.explain',
          'Read only looks things up. Ask me first waits for your yes before it changes or sends. What Bloom knows to delete always asks. A new bot starts with none of the services here.'
        )}
      </p>
      <ServicesLately reads={reads} />
      <ServicesDevices {...devices} />
    </div>
  )
}

export function ServicesPageContent({ bots }: { bots: readonly Bot[] }): React.JSX.Element {
  const t = useTranslate()
  const services = useServicesReads(bots)
  const devices = useServicesDevices(bots)
  const [finding, setFinding] = useState<{ bot: string | null } | null>(null)
  const [first, ...others] = bots
  const title = t('services.title', 'Services')
  const back = (): void => setFinding(null)
  const find: Find = (bot) => setFinding({ bot: bot && keyOfBot(bot) })
  return finding && first ? (
    <RailPage>
      <RailPageHeader
        title={
          <span className="flex items-center gap-2.5">
            <PageBackButton label={t('services.find.back', 'Back to Services')} onBack={back} />
            {t('services.add', 'Add a service')}
          </span>
        }
      />
      <RailPageBody>
        <FindPage
          bots={[first, ...others]}
          reads={services.reads}
          change={services.change}
          forBot={finding.bot}
          notice={<ServicesMayNot byHost={devices.byHost} />}
          leave={back}
        />
      </RailPageBody>
    </RailPage>
  ) : (
    <RailPage>
      <RailPageHeader
        title={title}
        actions={
          first ? (
            <RailPageSecondaryButton
              icon={<Plus />}
              label={t('services.add', 'Add a service')}
              aria-label={t('services.add', 'Add a service')}
              onClick={() => find(null)}
            />
          ) : null
        }
      />
      <RailPageBody>
        <RailPageScroll className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
          <div className="px-(--rail-page-gutter)">
            {first ? (
              <ServicesPageBody {...services} {...{ devices, find }} />
            ) : (
              <p className="pt-4 text-[13px] text-muted-foreground">
                {t('services.noBots', 'There is no bot here yet.')}
              </p>
            )}
          </div>
        </RailPageScroll>
      </RailPageBody>
    </RailPage>
  )
}

export default function ServicesPage(): React.JSX.Element {
  return <ServicesPageContent bots={ownBots(useBots())} />
}
