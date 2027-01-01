import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '#shared/bot-types'
import type { BotServicesView } from '#shared/bots/services/bot-services'
import { ownServiceKey } from '../../../../../bots/services/bot-service-list'
import { configureServiceGate } from '../../../../../bots/services/service-gate-source'
import { botToolRelay } from '../../../../../bots/tool-relay/bot-tool-relay'
import type * as BotToolsHost from '../../../../../bots/tools/bot-tools-host'
import { botToolsPath } from '../../../../../bots/tools/bot-tools-path'
import type * as BotHome from '../../../../../bots/workspaces/bot-home'
import type { RpcContext } from '../../../core'
import { BOT_SERVICES_METHODS, keepServiceLevel } from './bots-services'

vi.mock('../../../../../bots/workspaces/bot-home', async (original) => ({
  ...(await original<typeof BotHome>()),
  botHomeFolder: (bot: Pick<Bot, 'folder'>) => bot.folder
}))
// Only the person's own agent is asked for its list, which starts a program.
vi.mock('../../../../../bots/tools/bot-tools-host', async (original) => ({
  ...(await original<typeof BotToolsHost>()),
  inheritedTools: async () => [{ name: 'mail' }]
}))
vi.mock('./bots-tools', () => ({ botToolsHome: async () => ({}) }))

const change = BOT_SERVICES_METHODS.find(({ name }) => name === 'bots.services.change')!
const NOTES = { name: 'notes', url: 'https://notes.example/mcp' }
const TRACKER = { name: 'tracker', url: 'https://tracker.example/mcp' }
const notes = ownServiceKey(NOTES)
const tracker = ownServiceKey(TRACKER)

let home: string
let bot: Bot
function contextFor(caller: RpcContext['caller'], more: Partial<RpcContext> = {}): RpcContext {
  const records = {
    assertEnabled: () => {},
    list: () => [bot],
    update: async (_id: string, edit: (bot: Bot) => Partial<Bot>) =>
      (bot = { ...bot, ...edit(bot) })
  }
  const bots = { records, notifyBotsChanged: () => {} }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the methods read only runtime.parts.bots and who calls.
  return { runtime: { parts: { bots } }, caller, ...more } as unknown as RpcContext
}
const levels = (view: unknown) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the method answers this view.
  Object.fromEntries((view as BotServicesView).services.map(({ name, level }) => [name, level]))

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'bot-services-'))
  mkdirSync(dirname(botToolsPath(home)), { recursive: true })
  writeFileSync(botToolsPath(home), JSON.stringify({ servers: [NOTES, TRACKER] }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the methods read only these.
  bot = { id: 'scout', agent: 'claude', folder: home } as unknown as Bot
  configureServiceGate({
    bots: () => [bot],
    workspaceKey: () => null,
    folder: () => join(home, 'pins'),
    homeFolder: (each) => each.folder,
    hostFolder: () => join(home, 'host'),
    changed: () => {}
  })
})
afterEach(() => {
  botToolRelay.close()
  rmSync(home, { recursive: true, force: true })
})

describe('bots.services.change', () => {
  it('is refused for every agent and for anyone the bot is shared with', async () => {
    bot = { ...bot, services: { levels: {} } }
    const give = { do: 'level' as const, botId: 'scout', service: notes, level: 'all' as const }
    for (const context of [
      contextFor({ kind: 'local-cli' }),
      contextFor({ kind: 'paired-device', deviceId: 'd', agent: true }),
      contextFor(undefined)
    ]) {
      await expect(change.handler(give, context)).rejects.toThrow('Only your owner')
      await keepServiceLevel(context, bot, 'notes')
    }
    expect(bot.services).toEqual({ levels: {} })
  })

  it('takes nothing else from a bot that was there before the choice', async () => {
    const view = await change.handler(
      { do: 'level', botId: 'scout', service: notes, level: 'read' },
      contextFor({ kind: 'desktop' })
    )
    expect(levels(view)).toEqual({ Notes: 'read', Tracker: 'before' })
    expect(bot.services).toEqual({ owner: true, levels: { [notes]: 'read', [tracker]: 'before' } })
  })

  it('starts a tool the owner adds at Ask me first and keeps its level over a new address', async () => {
    bot = { ...bot, services: { levels: {} } }
    const owner = contextFor({ kind: 'desktop' })
    await keepServiceLevel(owner, bot, 'notes')
    expect(bot.services?.levels).toEqual({ [notes]: 'ask' })
    await change.handler({ do: 'level', botId: 'scout', service: notes, level: 'read' }, owner)
    const moved = { name: 'notes', url: 'https://notes.example/v2/mcp' }
    writeFileSync(botToolsPath(home), JSON.stringify({ servers: [moved, TRACKER] }))
    await keepServiceLevel(owner, bot, 'notes', notes)
    expect(bot.services?.levels).toEqual({ [ownServiceKey(moved)]: 'read' })
  })
})
