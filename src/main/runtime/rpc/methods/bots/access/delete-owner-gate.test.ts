import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { CLI_AGENT_CALLER_CLIENT_CAPABILITY } from '#shared/remote-runtime/cli-agent-caller-capability'
import { configureOwnerDevices } from '../../../../../bots/services/owner-devices'
import { OrcaRuntimeService } from '../../../../orca-runtime'
import { DESKTOP_RPC_CALLER, LOCAL_CLI_RPC_CALLER } from '../../../callers/rpc-caller-identity'
import { RpcDispatcher } from '../../../dispatcher'
import { BOT_METHODS } from '../../bots'

const paired = { clientKind: 'runtime', pairedDeviceId: 'device-1' } as const

let folder: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'delete-owner-'))
  const device = (deviceId: string, pairedAt: number) => ({
    deviceId,
    pairedAt,
    lastSeenAt: pairedAt,
    credentialKind: 'device-key'
  })
  configureOwnerDevices({
    devices: () => [device('device-1', 1), device('device-2', 9)],
    bots: () => [{ createdAt: 5 }],
    folder
  } as unknown as Parameters<typeof configureOwnerDevices>[0])
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

it.each([
  ['the local CLI', { caller: LOCAL_CLI_RPC_CALLER }, false],
  [
    'the CLI over a pairing',
    { ...paired, clientCapabilities: [CLI_AGENT_CALLER_CLIENT_CAPABILITY] },
    false
  ],
  ['a desktop window', { caller: DESKTOP_RPC_CALLER }, true],
  ['a paired desktop', paired, true],
  ['a phone', { ...paired, clientKind: 'mobile' }, true],
  ['a device that came in by a command', { ...paired, pairedDeviceId: 'device-2' }, false]
] as const)('bots.delete from %s', async (_caller, transport, allowed) => {
  const runtime = new OrcaRuntimeService(null)
  vi.spyOn(runtime.parts.bots.records, 'list').mockReturnValue([])
  const remove = vi.spyOn(runtime.parts.bots.records, 'delete').mockResolvedValue({ deleted: true })
  const response = await new RpcDispatcher({ runtime, methods: BOT_METHODS }).dispatch(
    { id: 'r1', authToken: 't', method: 'bots.delete', params: { botId: 'bot-1' } },
    transport
  )
  expect(response.ok).toBe(allowed)
  expect(remove).toHaveBeenCalledTimes(allowed ? 1 : 0)
})
