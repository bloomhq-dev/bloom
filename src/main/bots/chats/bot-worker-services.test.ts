import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, vi } from 'vitest'
import type { Bot } from '#shared/bot-types'
import { NO_BOT_SERVICES } from '#shared/bots/services/bot-services'
import type * as HostFolder from '../../mcp-servers/mcp-host-list-folder'
import { configureStarters, noteStarted } from '../services/bot-that-started'
import { botToolRelay } from '../tool-relay/bot-tool-relay'
import { botToolsPath } from '../tools/bot-tools-path'
import { botStructuredSessionWiring } from './bot-structured-session-wiring'

const where = vi.hoisted(() => ({ host: '' }))
vi.mock('../../mcp-servers/mcp-host-list-folder', async (original) => ({
  ...(await original<typeof HostFolder>()),
  mcpHostListFolder: () => where.host
}))

it('starts a bot’s worker in a project with what the bot may, and again once the bot gets a choice', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bot-worker-'))
  where.host = join(root, 'host')
  mkdirSync(dirname(botToolsPath(where.host)), { recursive: true })
  const shop = { id: 'shop-entry-1', name: 'shop', url: 'https://shop.example/mcp' }
  writeFileSync(botToolsPath(where.host), JSON.stringify({ servers: [shop] }))
  let bot = { id: 'scout', agent: 'claude', folder: 'scout', folderWorkspaceId: 'w' } as Bot
  configureStarters({
    db: () => null,
    homeBot: (sessionId) => (sessionId === 'lead' ? 'scout' : null),
    workspaceBot: () => null,
    bots: () => [bot],
    folder: () => join(root, 'kept')
  })
  const unused: object = new Proxy(() => unused, { get: () => unused })
  const wiring = botStructuredSessionWiring({
    store: () => ({ getBots: () => [bot], getSettings: () => ({}), getRepos: () => [] }),
    lookAround: { botOfLook: () => null, botOfTidyUp: () => null },
    bots: unused,
    chats: unused,
    work: unused
  } as unknown as Parameters<typeof botStructuredSessionWiring>[0])
  const launch = (sessionId: string) =>
    wiring.resolveSessionToolServers(
      { sessionId, provider: 'claude', location: { workspaceId: 'repo::/work' } } as Parameters<
        typeof wiring.resolveSessionToolServers
      >[0],
      root,
      false,
      undefined
    )
  try {
    noteStarted('worker', { sessionId: 'lead', paneKey: null })
    expect((await launch('worker')).servers).toHaveLength(1)
    expect(wiring.launchTools.outdated('worker')).toBe(false)

    bot = { ...bot, services: NO_BOT_SERVICES }
    expect(wiring.launchTools.outdated('worker')).toBe(true)
    expect(await wiring.launchTools.changed('worker')).toBe(true)
    expect(await launch('worker')).toMatchObject({ servers: [], ownerLeftOut: true })
    expect((await launch('mine')).servers).toHaveLength(1)
  } finally {
    botToolRelay.close()
    rmSync(root, { recursive: true, force: true })
  }
})
