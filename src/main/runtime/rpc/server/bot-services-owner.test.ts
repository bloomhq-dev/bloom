// Who may choose what a bot may do, over the real server: a command may make a pairing link, and a bot
// can run commands, so that link must not open the owner's choices.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Bot } from '#shared/bot-types'
import { NO_BOT_SERVICES, type BotServicesDevices } from '#shared/bots/services/bot-services'
import { RemoteRuntimeSharedControlConnection } from '#shared/remote-runtime/control/remote-runtime-shared-control-connection'
import { parsePairingCode } from '#shared/remote-runtime/pairing/pairing'
import { pairedRuntimeConnectionFromOffer } from '#shared/remote-runtime/pairing/paired-runtime-connection'
import {
  allowOwnerDevice,
  configureOwnerDevices,
  linkMadeInWindow,
  mayChooseServices
} from '../../../bots/services/owner-devices'
import { configureServiceGate } from '../../../bots/services/service-gate-source'
import { OrcaRuntimeService } from '../../orca-runtime'
import { requestRuntimePairingOffer } from './pairing/pairing-offer-requests'
import { readRuntimeMetadata } from './runtime-metadata'
import { OrcaRuntimeRpcServer } from './runtime-rpc'
import { sendRequest } from './runtime-rpc-test-harness'

const GIVE = { do: 'owner', botId: 'scout', on: true }
let root: string
let bot: Bot
let young: Bot | null
let server: OrcaRuntimeRpcServer
const clients: RemoteRuntimeSharedControlConnection[] = []

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'services-owner-'))
  const userDataPath = join(root, 'data')
  mkdirSync(userDataPath)
  young = null
  bot = {
    id: 'scout',
    name: 'Scout',
    agent: 'claude',
    folder: join(root, 'home'),
    createdAt: 1,
    services: NO_BOT_SERVICES
  } as unknown as Bot
  const runtime = new OrcaRuntimeService()
  server = new OrcaRuntimeRpcServer({ runtime, userDataPath, enableWebSocket: true, wsPort: 0 })
  Object.assign(runtime.parts.bots, {
    records: {
      assertEnabled: () => {},
      list: () => (young ? [young] : [bot]),
      update: async (_id: string, edit: (bot: Bot) => Partial<Bot> | null) =>
        (bot = { ...bot, ...edit(bot) })
    },
    notifyBotsChanged: () => {}
  })
  configureServiceGate({
    bots: () => [bot],
    workspaceKey: () => null,
    folder: () => join(root, 'pins'),
    homeFolder: (each) => each.folder,
    hostFolder: () => join(root, 'host'),
    changed: () => {}
  })
  await server.start()
})
afterEach(async () => {
  clients.splice(0).forEach((client) => client.close())
  await server.stop()
  rmSync(root, { recursive: true, force: true })
})

const byCommand = async (method: string, params: unknown) => {
  const { authToken, transports } = readRuntimeMetadata(join(root, 'data'))!
  return sendRequest(transports[0]!.endpoint, { id: 'r', method, params, authToken })
}
const linkByCommand = async () => {
  const answer = await byCommand('pairing.createOffer', { scope: 'runtime', address: '127.0.0.1' })
  return answer.result as { pairingUrl: string; deviceId: string }
}
const linkInWindow = async () => {
  const askedAt = Date.now()
  const offer = await requestRuntimePairingOffer(server, {
    address: '127.0.0.1',
    reach: 'this-computer'
  })
  if (!offer.available) {
    throw new Error(offer.reason)
  }
  linkMadeInWindow(offer.deviceId, askedAt)
  return offer
}
const connect = (pairingUrl: string) => {
  const client = new RemoteRuntimeSharedControlConnection(
    pairedRuntimeConnectionFromOffer(parsePairingCode(pairingUrl)!)
  )
  clients.push(client)
  return (method: string, params: unknown) =>
    client.request(method, params, 5_000) as Promise<{ ok: boolean; result?: unknown }>
}

it('refuses a command, and who comes in by a link a command made, until the owner allows it', async () => {
  expect(await byCommand('bots.services.change', GIVE)).toMatchObject({ ok: false })
  const link = await linkByCommand()
  const call = connect(link.pairingUrl)
  expect(await call('bots.services.change', GIVE)).toMatchObject({ ok: false })
  const allowSelf = { allow: { id: link.deviceId, may: true } }
  expect(await call('bots.services.devices', allowSelf)).toMatchObject({ ok: false })
  expect(await call('bots.services.devices', { outside: true })).toMatchObject({ ok: false })
  expect(await call('bots.services.devices', {})).toMatchObject({
    result: { may: false, devices: [] }
  })
  expect(bot.services).toEqual(NO_BOT_SERVICES)

  allowOwnerDevice(link.deviceId, true)
  expect(await call('bots.services.change', GIVE)).toMatchObject({ ok: true })
  expect(bot.services).toMatchObject({ owner: true })
}, 30_000)

it('takes the owner on a device whose link a window made, and who may take it from another', async () => {
  const mine = await linkInWindow()
  const call = connect(mine.pairingUrl)
  expect(await call('bots.services.change', GIVE)).toMatchObject({ ok: true })
  const other = await linkByCommand()
  const otherCall = connect(other.pairingUrl)
  await otherCall('bots.services.list', { botId: 'scout' })
  const { result } = await call('bots.services.devices', {})
  expect((result as BotServicesDevices).devices).toMatchObject([
    { id: mine.deviceId, may: true, self: true },
    { id: other.deviceId, may: false }
  ])
  expect(
    await call('bots.services.devices', { allow: { id: mine.deviceId, may: false } })
  ).toMatchObject({ result: { may: false } })
  expect(await call('bots.services.change', GIVE)).toMatchObject({ ok: false })
}, 30_000)

it('trusts no link that a command was given, whichever of the two asked first', async () => {
  const mine = await linkInWindow()
  const same = await linkByCommand()
  expect(same.deviceId).toBe(mine.deviceId)
  expect(await connect(same.pairingUrl)('bots.services.change', GIVE)).toMatchObject({ ok: false })

  const theirs = await linkByCommand()
  await new Promise((resolve) => setTimeout(resolve, 5))
  const again = await linkInWindow()
  expect(again.deviceId).toBe(theirs.deviceId)
  expect(await connect(again.pairingUrl)('bots.services.change', GIVE)).toMatchObject({ ok: false })
}, 30_000)

it('refuses who came in by a command the old switch and deleting a bot, and is no first device once the oldest bot is gone', async () => {
  const { pairingUrl } = await linkByCommand()
  const call = connect(pairingUrl)
  await call('bots.services.list', { botId: 'scout' })
  expect(
    await call('bots.tools.setHostMcpServers', { botId: 'scout', enabled: true })
  ).toMatchObject({ ok: false })
  expect(await call('bots.delete', { botId: 'scout' })).toMatchObject({ ok: false })
  expect(bot.services).toEqual(NO_BOT_SERVICES)
  young = { ...bot, id: 'young', createdAt: Date.now() + 60_000 }
  expect(await call('bots.services.devices', {})).toMatchObject({ result: { may: false } })
}, 30_000)

it('does not trust a link of a command because a window asked for one at the same time', async () => {
  const askedAt = Date.now()
  await new Promise((resolve) => setTimeout(resolve, 3))
  const theirs = await linkByCommand()
  linkMadeInWindow(theirs.deviceId, askedAt)
  expect(await connect(theirs.pairingUrl)('bots.services.change', GIVE)).toMatchObject({
    ok: false
  })
}, 30_000)

it('lets no device choose once the file with who may can’t be read', () => {
  const folder = join(root, 'own')
  const source = {
    devices: () => [{ deviceId: 'd', pairedAt: 1, credentialKind: 'device-key' }],
    bots: () => [{ createdAt: 5 }],
    folder
  } as unknown as Parameters<typeof configureOwnerDevices>[0]
  const may = () =>
    mayChooseServices({ caller: { kind: 'paired-device', deviceId: 'd' } } as Parameters<
      typeof mayChooseServices
    >[0])
  configureOwnerDevices(source)
  expect(may()).toBe(true)
  allowOwnerDevice('d', false)
  writeFileSync(join(folder, 'owner-devices.json'), '{"devi')
  configureOwnerDevices(source)
  expect(may()).toBe(false)
})
