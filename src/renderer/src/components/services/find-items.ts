// What the page Find lists: every service Bloom can connect, and the skills and plugins it knows.
// All from what the app has at hand; nothing is asked of a service to draw it.
import type { Translate } from '@/i18n/use-translate'
import {
  BOT_APP_CATEGORIES,
  botAppCategoryName,
  DIRECT_APPS,
  directAppLine,
  matchesAppQuery,
  type BotDirectApp
} from '@/components/bots/apps/bot-app-catalog'
import { connectorAdded, type BotConnector } from '@/components/bots/connectors/bot-connectors'
import type { PluginListEntry } from '@/components/plugins/list/plugin-list-entries'
import { catalogAppAt, type BotAppCategory } from '#shared/bots/connectors/bot-mcp-apps'
import { COMPOSIO_SESSION_MCP_URL } from '#shared/composio/composio-apps'
import { COMPOSIO_CURATED_APPS } from '#shared/composio/composio-curated-apps'
import { isUsed, type ServiceAtBot } from './services-groups'
import type { BotServicesRead } from './services-reads'
import type { FoundSkill } from './use-find-extras'

export type FindKind = 'service' | 'skill' | 'plugin'
export type FindMcpApp = Extract<BotDirectApp, { route: 'mcp' }>

export type FindItem = {
  id: string
  name: string
  /** What it is for. */
  line: string
  connected: boolean
  /** Who uses it now. */
  bots: readonly string[]
  /** Other words a search finds it by. */
  also: readonly string[]
} & (
  | { kind: 'service'; from: 'app'; app: FindMcpApp; at: readonly ServiceAtBot[] }
  | { kind: 'service'; from: 'own'; detail: string; at: readonly ServiceAtBot[] }
  | { kind: 'service'; from: 'composio'; at: readonly ServiceAtBot[] }
  | { kind: 'service'; from: 'address'; at: readonly ServiceAtBot[] }
  | { kind: 'service'; from: 'connector'; connector: BotConnector; category: BotAppCategory }
  | { kind: 'skill'; skill: FoundSkill }
  | { kind: 'plugin'; plugin: PluginListEntry }
)

export type FindSection = { id: string; title: string; items: FindItem[] }

const COMPOSIO_NAMES = COMPOSIO_CURATED_APPS.map(({ name }) => name)

/** Which tile a service of a bot belongs to. */
function tileOf({ service: { name, detail } }: ServiceAtBot): string {
  return COMPOSIO_SESSION_MCP_URL.test(detail)
    ? 'composio'
    : (catalogAppAt(detail)?.id ?? `own ${name.toLowerCase()}`)
}

export function serviceItems(
  reads: readonly BotServicesRead[],
  connectors: readonly BotConnector[],
  t: Translate
): FindItem[] {
  const placed = new Map<string, ServiceAtBot[]>()
  for (const read of reads) {
    for (const service of read.view?.services ?? []) {
      const each = { read, service }
      const key = tileOf(each)
      placed.set(key, [...(placed.get(key) ?? []), each])
    }
  }
  const at = (key: string) => {
    const found = placed.get(key) ?? []
    return {
      at: found,
      connected: found.length > 0,
      bots: found.filter(({ service }) => isUsed(service)).map(({ read }) => read.bot.name)
    }
  }
  const own = [...placed].flatMap(([key, [first]]): FindItem[] =>
    key.startsWith('own ') && first
      ? [
          {
            id: key,
            kind: 'service',
            from: 'own',
            name: first.service.name,
            detail: first.service.detail,
            line: t('services.find.own', 'Added by you'),
            also: [first.service.detail],
            ...at(key)
          }
        ]
      : []
  )
  return [
    ...DIRECT_APPS.flatMap((app): FindItem[] => {
      if (app.route === 'mcp') {
        return [
          {
            id: app.id,
            kind: 'service',
            from: 'app',
            app,
            name: app.name,
            line: directAppLine(app),
            also: [botAppCategoryName(app.category)],
            ...at(app.id)
          }
        ]
      }
      const connector =
        app.route === 'connector' ? connectors.find(({ id }) => id === app.connector) : undefined
      if (!connector) {
        return []
      }
      const bots = reads.filter(({ bot }) => connectorAdded(bot, connector.id))
      return [
        {
          id: `connector ${connector.id}`,
          kind: 'service',
          from: 'connector',
          connector,
          category: app.category,
          name: connector.label,
          line: directAppLine(app),
          also: [botAppCategoryName(app.category)],
          connected: bots.length > 0,
          bots: bots.map(({ bot }) => bot.name)
        }
      ]
    }),
    ...own,
    {
      id: 'composio',
      kind: 'service',
      from: 'composio',
      name: 'Composio',
      line: t('services.find.composio', 'Many more apps, through one account'),
      also: COMPOSIO_NAMES,
      ...at('composio')
    },
    {
      id: 'address',
      kind: 'service',
      from: 'address',
      name: t('services.find.address', 'By its address'),
      line: t('services.find.addressLine', 'A service that is not listed here'),
      also: ['mcp', 'url'],
      at: [],
      connected: false,
      bots: []
    }
  ]
}

export const skillItems = (skills: readonly FoundSkill[], t: Translate): FindItem[] =>
  skills.map((skill) => ({
    id: `skill ${skill.name}`,
    kind: 'skill',
    skill,
    name: skill.name,
    line: skill.description ?? t('services.find.skill', 'Instructions for an agent'),
    connected: true,
    bots: skill.bots,
    also: [skill.description ?? '']
  }))

export const pluginItems = (plugins: readonly PluginListEntry[], t: Translate): FindItem[] =>
  plugins.map((plugin) => ({
    id: `plugin ${plugin.pluginKey}`,
    kind: 'plugin',
    plugin,
    name: plugin.name,
    line: plugin.description ?? t('services.find.plugin', 'An addition to Bloom'),
    connected: plugin.installed !== null,
    bots: [],
    also: [plugin.description ?? '', plugin.publisher ?? '']
  }))

export const foundBy = (query: string, item: FindItem): boolean =>
  matchesAppQuery(query, item.name, item.line, ...item.also, ...item.bots)

/** The app of Composio a search is after, so its tile can say it has it. */
export const composioHit = (query: string): string | undefined =>
  query.trim() && !matchesAppQuery(query, 'Composio')
    ? COMPOSIO_NAMES.find((name) => matchesAppQuery(query, name))
    : undefined

/** What is connected first, then by what it is for. Skills and plugins come last, so that reading
 *  them never moves a tile that is there already. */
export function findSections(items: readonly FindItem[], t: Translate): FindSection[] {
  const services = items.filter((item) => item.kind === 'service')
  const rest = services.filter((item) => !item.connected)
  const plugins = items.filter((item) => item.kind === 'plugin')
  const sections: FindSection[] = [
    {
      id: 'connected',
      title: t('services.find.connected', 'Connected'),
      items: services.filter((item) => item.connected)
    },
    ...BOT_APP_CATEGORIES.map((category) => ({
      id: category,
      title: botAppCategoryName(category),
      items: rest.filter(
        (item) =>
          (item.from === 'app' && item.app.category === category) ||
          (item.from === 'connector' && item.category === category)
      )
    })),
    {
      id: 'others',
      title: t('services.find.others', 'Not in this list'),
      items: rest.filter((item) => item.from === 'composio' || item.from === 'address')
    },
    {
      id: 'skills',
      title: t('services.find.skills', 'Skills'),
      items: items.filter((item) => item.kind === 'skill')
    },
    {
      id: 'plugins',
      title: t('services.find.pluginsHere', 'Plugins in Bloom'),
      items: plugins.filter((item) => item.connected)
    },
    {
      id: 'more-plugins',
      title: t('services.find.pluginsMore', 'More plugins'),
      items: plugins.filter((item) => !item.connected)
    }
  ]
  return sections.filter((section) => section.items.length > 0)
}
