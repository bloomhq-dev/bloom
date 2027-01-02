// The key of a provider spends money. Each case names a way it could leak from the card in a bot's chat,
// or be given by someone who is not the person at the computer.
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ConnectorOfferSchema,
  connectorOfferBody
} from '#shared/bots/connectors/bot-connector-offer'
import { cloudConnectedAnswer, cloudOfferReply } from '#shared/bots/connectors/cloud-offer'
import { cloudKeyPrompt } from '#shared/cloud-machines/cloud-keys'
import { BotConnectorOffer } from '#shared/rpc-contract/bots-look-around-params'
import {
  DESKTOP_RPC_CALLER,
  LOCAL_CLI_RPC_CALLER,
  type RpcCallerIdentity
} from '../runtime/rpc/callers/rpc-caller-identity'
import type { RpcContext } from '../runtime/rpc/core'
import { CLOUD_MACHINES_METHODS } from '../runtime/rpc/methods/cloud-machines/cloud-machines-methods'
import { createInstaboxProvider } from '../sandbox-providers/instabox/instabox-provider'
import { startInstaboxStandIn } from '../sandbox-providers/instabox/instabox-stand-in.test-fixture'
import type * as CloudMachinesModule from './cloud-machines'

const SAMPLE = `ibk_${'s'.repeat(52)}`

const { connect } = vi.hoisted(() => ({ connect: vi.fn(async () => {}) }))
vi.mock('./cloud-machines', async (original) => ({
  ...(await original<typeof CloudMachinesModule>()),
  cloudMachinesOf: async () => ({ connect })
}))

const method = CLOUD_MACHINES_METHODS.find(({ name }) => name === 'cloudMachines.connect')!
const give = async (caller: RpcCallerIdentity): Promise<unknown> =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler reads only the caller.
  method.handler({ provider: 'instabox', key: SAMPLE } as never, { caller } as RpcContext)

afterEach(() => void connect.mockClear())

describe('the card for the key of a cloud machine', () => {
  it('takes a key only from a window on the computer itself', async () => {
    for (const caller of [
      LOCAL_CLI_RPC_CALLER,
      { kind: 'paired-device', deviceId: 'd', agent: true } as const
    ]) {
      await expect(give(caller)).rejects.toThrow('Only the person at the computer')
    }
    expect(connect).not.toHaveBeenCalled()
    expect(method.callers).toEqual({ phone: 'refused', teammate: 'refused' })
    expect(method.share).toBe('not-shared')
    await expect(give(DESKTOP_RPC_CALLER)).resolves.toEqual({ done: true })
    expect(connect).toHaveBeenCalledWith('instabox', SAMPLE)
  })

  it('has no place for a key in what the chat saves, a phone shows or a bot hears', () => {
    const offer = ConnectorOfferSchema.parse({ botId: 'b', source: 'instabox', key: SAMPLE })
    expect(connectorOfferBody(offer, 'Poppy')).toEqual({
      kind: 'status',
      text: 'Poppy asks to connect InstaBox. Do that in Bloom on your computer, in Settings under Cloud machines.',
      presentation: 'connector-offer',
      connectorOffer: { botId: 'b', source: 'instabox' }
    })
    expect(
      BotConnectorOffer.parse({ callerSessionId: 's', source: 'instabox', key: SAMPLE })
    ).toEqual({ callerSessionId: 's', source: 'instabox' })
    expect(cloudConnectedAnswer('instabox', 10)).toBe(
      'InstaBox is connected. The plan allows 10 machines at the same time.'
    )
    expect(
      cloudOfferReply({
        id: 'instabox',
        connected: true,
        account: null,
        trouble: { kind: 'other', text: SAMPLE }
      })
    ).not.toContain(SAMPLE)
  })

  it('tells an agent with a browser to leave the key alone, and holds none', () => {
    expect(cloudKeyPrompt('instabox')).toBe(`Make an API key for Bloom at InstaBox, in my browser.
1. Open https://dashboard.instabox.sh/api-keys. If it asks to sign in, stop and let me do that.
2. Press Create Key. Name it "Bloom".
3. Under Permissions choose Restricted. Turn on Read, Write and Delete for Machines, and Read, Write and Delete for Snapshots.
4. Check that all six are on and that Full access is off. Then stop: I press Create and copy the key myself.
Do not read, copy or repeat the key, and change nothing else on the page.`)
    expect(cloudKeyPrompt('boxd')).toBeNull()
  })

  it('says and logs a wrong key without the key', async () => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {})
    )
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: no machine is made here.
    const standIn = await startInstaboxStandIn({} as never)
    try {
      const provider = await createInstaboxProvider(SAMPLE, { baseUrl: standIn.url })
      const error: unknown = await provider.account().catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(Error)
      const { inspect } = await import('node:util')
      expect(inspect(error, { depth: 9, showHidden: true })).not.toContain(SAMPLE)
      expect(JSON.stringify(logged.map(({ mock }) => mock.calls))).not.toContain(SAMPLE)
    } finally {
      await standIn.stop()
      logged.forEach((spy) => spy.mockRestore())
    }
  })
})
