import { describe, expect, it } from 'vitest'
import type { ExecutionHostId } from '../../execution-host/execution-host'
import { BotSidebarViewParam } from '../../rpc-contract/client-ui/client-ui-bot-params'
import {
  besideMain,
  keepServersTogether,
  mainBotsByHost,
  mainBotStatus,
  putBehindMain,
  separateChoice,
  serversByHost,
  withBehindMain,
  withoutFollowers,
  type MainBotEntry
} from './bot-sidebar-main-bots'
import { DEFAULT_BOT_SIDEBAR_VIEW, normalizeBotSidebarView } from './bot-sidebar-view'

type Host = ExecutionHostId
const RS2: Host = 'runtime:north-1'
const RS4: Host = 'runtime:north-2'
const bot = (hostId: Host, id: string): MainBotEntry => ({
  kind: 'bot',
  id: `${hostId}/${id}`,
  bot: { hostId }
})
const group = (hostId: Host, id: string, createdAt = 1): MainBotEntry => ({
  kind: 'group',
  id: `${hostId}/${id}`,
  group: { hostId, createdAt }
})
const list = [
  bot('local', 'mine'),
  bot(RS2, 'coder'),
  group(RS2, 'dev'),
  group('local', 'room'),
  bot(RS2, 'tester'),
  bot(RS4, 'a'),
  bot(RS4, 'b')
]
const nobody = () => false
const ids = (entries: readonly { id: string }[]) => entries.map(({ id }) => id)

describe('mainBotsByHost', () => {
  it('shows only the group of a server without a choice, and all bots of this computer', () => {
    expect([...mainBotsByHost(list, {}, nobody)]).toEqual([[RS2, 'runtime:north-1/dev']])
  })

  it('follows the choice, also for this computer', () => {
    const choices = { [RS2]: 'all', [RS4]: 'runtime:north-2/b', local: 'local/mine' }
    expect([...mainBotsByHost(list, choices, nobody)]).toEqual([
      ['local', 'local/mine'],
      [RS4, 'runtime:north-2/b']
    ])
  })

  it('falls back to the default when the chosen one is gone', () => {
    const choices = { [RS2]: 'runtime:north-1/gone', [RS4]: 'runtime:north-2/gone' }
    expect([...mainBotsByHost(list, choices, nobody)]).toEqual([[RS2, 'runtime:north-1/dev']])
  })

  it('keeps the oldest group when another is made, wherever it stands', () => {
    const later = [group(RS2, 'new', 9), ...list]
    expect(mainBotsByHost(later, {}, nobody).get(RS2)).toBe('runtime:north-1/dev')
  })

  it('leaves the computer of another person alone', () => {
    expect(mainBotsByHost(list, {}, (hostId) => hostId === RS2).size).toBe(0)
  })
})

describe('putBehindMain', () => {
  const mains = new Map([[RS2, 'runtime:north-1/dev']])

  it('loses no row: each is listed or behind the main one', () => {
    const { shown, behind } = putBehindMain(list, mains, new Set())
    expect(ids(shown)).toEqual([
      'local/mine',
      'runtime:north-1/dev',
      'local/room',
      'runtime:north-2/a',
      'runtime:north-2/b'
    ])
    expect(ids(behind.get('runtime:north-1/dev')!)).toEqual([
      'runtime:north-1/coder',
      'runtime:north-1/tester'
    ])
    expect(ids(withBehindMain(shown, behind)).toSorted()).toEqual(ids(list).toSorted())
  })

  it('hides nothing behind a main row that is not listed itself', () => {
    const listed = list.filter(({ id }) => id !== 'runtime:north-1/dev')
    const { shown, behind } = putBehindMain(listed, mains, new Set())
    expect(shown).toBe(listed)
    expect(behind.size).toBe(0)
  })

  it('keeps the open row in its place', () => {
    const { shown } = putBehindMain(list, mains, new Set(['runtime:north-1/coder']))
    expect(ids(shown).slice(0, 3)).toEqual([
      'local/mine',
      'runtime:north-1/coder',
      'runtime:north-1/dev'
    ])
  })
})

describe('separate rows', () => {
  it('remember the main one, and stand right below it without losing a row', () => {
    const choices = { [RS2]: separateChoice('runtime:north-1/tester') }
    expect(mainBotsByHost(list, choices, nobody).size).toBe(0)
    const servers = serversByHost(list, choices, nobody)
    expect(servers.get(RS2)).toMatchObject({ main: 'runtime:north-1/tester', separate: true })
    expect(servers.has('local')).toBe(false)
    const none = () => undefined
    const drop = { relativeTo: 'runtime:north-1/dev', after: false }
    expect(besideMain(drop, servers, ['local/mine'], none)).toEqual({
      relativeTo: 'runtime:north-1/tester',
      after: true
    })
    expect(besideMain(drop, servers, ['runtime:north-1/coder'], none)).toBe(drop)
    expect(withoutFollowers(ids(list), servers, ['local/mine'], none)).toEqual([
      'local/mine',
      'local/room',
      'runtime:north-1/tester',
      'runtime:north-2/a',
      'runtime:north-2/b'
    ])
    const folder = (id: string) => (id === 'runtime:north-1/coder' ? 'folder' : undefined)
    const together = (placeOf: (id: string) => string | undefined) =>
      ids(keepServersTogether(list, servers.values(), placeOf))
    expect(together(() => undefined)).toEqual([
      'local/mine',
      'local/room',
      'runtime:north-1/tester',
      'runtime:north-1/coder',
      'runtime:north-1/dev',
      'runtime:north-2/a',
      'runtime:north-2/b'
    ])
    expect(together(folder)).toEqual([
      'local/mine',
      'runtime:north-1/coder',
      'local/room',
      'runtime:north-1/tester',
      'runtime:north-1/dev',
      'runtime:north-2/a',
      'runtime:north-2/b'
    ])
  })
})

describe('mainBotStatus', () => {
  it('shows a wait behind it over its own failure, and a failure behind it over its own work', () => {
    expect(mainBotStatus('working', ['working', 'permission'])).toBe('permission')
    expect(mainBotStatus('failed', ['permission'])).toBe('permission')
    expect(mainBotStatus('working', ['failed'])).toBe('failed')
    expect(mainBotStatus(null, ['working'])).toBe('working')
    expect(mainBotStatus('done', [])).toBe('done')
  })
})

it('remembers the choice and what is open on the way to the saved options, and drops the rest', () => {
  const mainBots = { [RS2]: 'all' }
  const openMainBots = [RS4]
  const sent = BotSidebarViewParam.parse({ ...DEFAULT_BOT_SIDEBAR_VIEW, openMainBots })
  expect(normalizeBotSidebarView(sent).openMainBots).toEqual(openMainBots)
  expect(normalizeBotSidebarView({ openMainBots: { [RS4]: true } }).openMainBots).toEqual([])
  expect(BotSidebarViewParam.parse({ ...DEFAULT_BOT_SIDEBAR_VIEW, mainBots }).mainBots).toEqual(
    mainBots
  )
  expect(normalizeBotSidebarView({ mainBots: { [RS2]: 'all', [RS4]: 3 } }).mainBots).toEqual(
    mainBots
  )
  expect(normalizeBotSidebarView({ mainBots: ['all'] }).mainBots).toEqual({})
  const openBehindBots = [`bot:${RS4}:fish`]
  const open = BotSidebarViewParam.parse({ ...DEFAULT_BOT_SIDEBAR_VIEW, openBehindBots })
  expect(normalizeBotSidebarView(open).openBehindBots).toEqual(openBehindBots)
})
