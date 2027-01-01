// Find: one search over every service Bloom can connect and the skills and plugins it knows, and
// per tile the choice per bot. It opens from Services and draws from what the app has at hand.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { useBotConnectorState } from '@/components/bots/connectors/bot-connectors'
import { RailPageScroll } from '@/components/rail-page/RailPage'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { hasVisibleOverlay } from '@/lib/overlay-interaction/visible-overlay'
import type { Bot } from '#shared/bot-types'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { FindDetail } from './FindDetail'
import { FindHero } from './FindHero'
import { FindSign } from './FindSign'
import {
  composioHit,
  findSections,
  foundBy,
  pluginItems,
  serviceItems,
  skillItems,
  type FindItem,
  type FindSection
} from './find-items'
import type { ChangeServices } from './ServiceLevelRow'
import { keyOfBot, type BotServicesRead } from './services-reads'
import { useFindExtras } from './use-find-extras'

/** A section shows this many, and so many more each time the person asks. */
const FIRST_LOOK = 12
const MORE = 120
type Kind = 'all' | 'connected' | FindItem['kind']
const EDITABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]'

const inKind = (kind: Kind, item: FindItem): boolean =>
  kind === 'all' ||
  (kind === 'connected' ? item.kind === 'service' && item.connected : item.kind === kind)

function Tile({
  item,
  hit,
  chosen,
  choose
}: {
  item: FindItem
  /** The app of Composio the search is after. */
  hit: string | undefined
  chosen: boolean
  choose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [first, second] = item.bots
  const line =
    hit && item.id === 'composio'
      ? t('services.find.has', 'Has {{app}}', { app: hit })
      : first === undefined
        ? item.connected && item.kind === 'service'
          ? t('services.nobody', 'No bot uses it.')
          : item.line
        : second === undefined
          ? first
          : item.bots.length === 2
            ? `${first}, ${second}`
            : t('services.find.botsMore', '{{bot}} and {{value}} more', {
                bot: first,
                value: item.bots.length - 1
              })
  return (
    <li>
      <button
        type="button"
        data-find-tile={item.id}
        aria-expanded={chosen}
        className={cn(
          'flex h-full w-full flex-col items-center rounded-lg px-1.5 py-2.5 text-center outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring',
          chosen && 'bg-accent hover:bg-accent'
        )}
        onClick={choose}
      >
        <FindSign item={item} />
        <span className="mt-2 line-clamp-2 text-[13px] leading-4.5 font-medium wrap-anywhere">
          {item.name}
        </span>
        <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground wrap-anywhere">
          {line}
        </span>
      </button>
    </li>
  )
}

function Tiles({
  section,
  hit,
  chosen,
  choose
}: {
  section: FindSection
  hit: string | undefined
  chosen: string | null
  choose: (id: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [count, setCount] = useState(FIRST_LOOK)
  const shown = section.items.slice(0, count)
  return (
    <section aria-label={section.title} className="px-3 py-3">
      <div className="flex items-baseline justify-between px-1.5 text-[13px]">
        <h2 className="font-medium">{section.title}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{section.items.length}</span>
      </div>
      <ul className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-1">
        {shown.map((item) => (
          <Tile
            key={item.id}
            {...{ item, hit }}
            chosen={chosen === item.id}
            choose={() => choose(item.id)}
          />
        ))}
      </ul>
      {shown.length < section.items.length ? (
        <Button
          variant="outline"
          size="toolbar"
          className="mt-2 ml-1.5"
          onClick={() => setCount(count + MORE)}
        >
          {section.items.length > count + MORE
            ? t('services.find.showMore', 'Show more')
            : t('services.find.showAll', 'Show all {{value}}', { value: section.items.length })}
        </Button>
      ) : null}
    </section>
  )
}

function Kinds({
  items,
  kind,
  setKind
}: {
  items: readonly FindItem[]
  kind: Kind
  setKind: (kind: Kind) => void
}): React.JSX.Element {
  const t = useTranslate()
  const kinds: [Kind, string][] = [
    ['all', t('services.find.everything', 'Everything')],
    ['connected', t('services.find.connected', 'Connected')],
    ['service', t('services.title', 'Services')],
    ['skill', t('services.find.skills', 'Skills')],
    ['plugin', t('services.find.plugins', 'Plugins')]
  ]
  return (
    <div
      role="group"
      aria-label={t('services.find.kinds', 'Kinds')}
      className="scrollbar-none flex shrink-0 gap-0.5 overflow-x-auto border-b border-border p-2 @min-[48rem]/rail-page:w-42 @min-[48rem]/rail-page:flex-col @min-[48rem]/rail-page:overflow-visible @min-[48rem]/rail-page:border-r @min-[48rem]/rail-page:border-b-0"
    >
      {kinds.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={kind === id}
          className={cn(
            'flex h-8 shrink-0 items-center justify-between gap-2 rounded-md px-2.5 text-[13px] text-muted-foreground outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
            kind === id && 'bg-accent font-medium text-foreground hover:bg-accent'
          )}
          onClick={() => setKind(id)}
        >
          {name}
          <span className="text-xs font-normal tabular-nums">
            {items.filter((item) => item.id !== 'address' && inKind(id, item)).length}
          </span>
        </button>
      ))}
    </div>
  )
}

export function FindPage({
  bots,
  reads,
  change,
  forBot,
  notice,
  leave
}: {
  /** At least one. */
  bots: readonly [Bot, ...Bot[]]
  reads: readonly BotServicesRead[]
  change: ChangeServices
  /** The bot it was opened for stands first in every choice. */
  forBot: string | null
  notice: ReactNode
  leave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('all')
  const [chosen, setChosen] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const detail = useRef<HTMLElement>(null)
  // What can be connected is asked of this computer when it has a bot, else of the first bot's.
  const state = useBotConnectorState(
    bots.find(({ hostId }) => hostId === LOCAL_EXECUTION_HOST_ID) ?? bots[0]
  )
  const connectors = state.catalog.filter(
    (connector) =>
      connector.id !== 'webhooks' && (state.available(connector) || state.added(connector))
  )
  const { skills, plugins } = useFindExtras(bots)
  const ordered = useMemo(
    () =>
      [...reads].sort(
        (a, b) => Number(keyOfBot(b.bot) === forBot) - Number(keyOfBot(a.bot) === forBot)
      ),
    [reads, forBot]
  )
  const items = [
    ...serviceItems(ordered, connectors, t),
    ...skillItems(skills, t),
    ...pluginItems(plugins, t)
  ]
  const found = items.filter((item) => foundBy(query, item))
  const sections = findSections(
    found.filter((item) => inKind(kind, item)),
    t
  )
  const nothing =
    sections.length === 0 ||
    (query !== '' &&
      (kind === 'all' || kind === 'service') &&
      !sections.some((section) => section.items.some((item) => item.kind === 'service')))
  const open = items.find((item) => item.id === chosen)
  const hit = composioHit(query)

  const close = (): void => {
    const tile = chosen
    setChosen(null)
    requestAnimationFrame(() => {
      const back = list.current?.querySelector<HTMLElement>(
        `[data-find-tile="${CSS.escape(tile ?? '')}"]`
      )
      back?.focus({ preventScroll: true })
      back?.scrollIntoView({ block: 'nearest' })
    })
  }
  const choose = (id: string): void => {
    if (id === chosen) {
      close()
      return
    }
    setChosen(id)
    requestAnimationFrame(() => {
      // In a narrow window the choice takes the place of the tiles.
      if (list.current?.offsetParent === null) {
        box.current?.scrollIntoView({ block: 'start' })
        detail.current?.focus({ preventScroll: true })
      }
    })
  }

  const escape = useRef(() => {})
  useEffect(() => {
    escape.current = () => (query ? setQuery('') : chosen ? close() : leave())
  })
  useEffect(() => {
    search.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent): void => {
      const { target } = event
      const editing = target instanceof HTMLElement && target.matches(EDITABLE)
      if (hasVisibleOverlay() || (editing && target !== search.current)) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        escape.current()
      } else if (
        event.key === '/' &&
        !editing &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault()
        search.current?.focus()
      }
    }
    addAppKeyListener('keydown', onKey)
    return () => removeAppKeyListener('keydown', onKey)
  }, [])

  return (
    <RailPageScroll className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
      <FindHero items={items} />
      <div className="relative px-(--rail-page-gutter) pb-6">
        {open?.kind === 'service' ? <div className="pb-3 empty:hidden">{notice}</div> : null}
        <div ref={box} className="rounded-2xl border border-border bg-muted">
          <label className="group sticky top-0 z-10 flex h-13 items-center gap-3 rounded-t-2xl bg-muted px-4">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={search}
              type="search"
              value={query}
              placeholder={t('services.find.search', 'Search services, skills and plugins')}
              aria-label={t('services.find.search', 'Search services, skills and plugins')}
              className="h-full min-w-0 flex-1 bg-transparent text-base text-ellipsis outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              onChange={(event) => {
                setQuery(event.target.value)
                setChosen(null)
              }}
              onKeyDown={(event) => {
                const first = sections[0]?.items[0]
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && query && first) {
                  setChosen(first.id)
                }
              }}
            />
            <kbd
              aria-hidden
              className="rounded-md border border-border bg-background px-2 font-sans text-xs leading-5 text-muted-foreground group-focus-within:invisible"
            >
              /
            </kbd>
          </label>
          <div className="m-1 mt-0 rounded-xl border border-border bg-background @min-[48rem]/rail-page:flex">
            <Kinds
              items={found}
              kind={kind}
              setKind={(next) => {
                setKind(next)
                setChosen(null)
              }}
            />
            <div
              ref={list}
              className={cn(
                'min-w-0 flex-1 divide-y divide-border',
                open && '@max-[48rem]/rail-page:hidden'
              )}
            >
              {sections.map((section) => (
                <Tiles
                  key={`${section.id} ${query ? 'search' : ''}`}
                  {...{ section, hit, chosen, choose }}
                />
              ))}
              {nothing ? (
                <div className="px-4 py-10 text-center text-[13px]">
                  <p className="font-medium wrap-anywhere">
                    {query && sections.length > 0
                      ? t('services.find.noService', 'No service called “{{query}}”', { query })
                      : query
                        ? t('services.find.nothing', 'Nothing called “{{query}}”', { query })
                        : t('services.find.nothingHere', 'Nothing here yet')}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {t(
                      'services.find.nothingText',
                      'Do you have the address of a service? Then you can add it yourself.'
                    )}
                  </p>
                  <Button
                    variant="outline"
                    size="toolbar"
                    className="mt-3"
                    onClick={() => setChosen('address')}
                  >
                    {t('services.find.byAddress', 'Add by its address')}
                  </Button>
                </div>
              ) : null}
            </div>
            {open ? (
              <div className="@min-[48rem]/rail-page:w-85 @min-[48rem]/rail-page:shrink-0 @min-[48rem]/rail-page:border-l @min-[48rem]/rail-page:border-border">
                <FindDetail
                  key={open.id}
                  ref={detail}
                  item={open}
                  reads={ordered}
                  {...{ change, close }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </RailPageScroll>
  )
}
