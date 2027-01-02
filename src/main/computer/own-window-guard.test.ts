import { beforeEach, expect, it, vi } from 'vitest'
import { COMPUTER_METHODS } from '../runtime/rpc/methods/computer/computer'
import { closeOwnWindowWhen } from './own-window-guard'
import * as sidecar from './sidecar-transport/sidecar-client'

vi.mock('./sidecar-transport/sidecar-client')
vi.mock('./computer-team-policy')

const LOOKS_OR_ACTS = [
  'getAppState',
  'click',
  'performSecondaryAction',
  'scroll',
  'drag',
  'typeText',
  'pressKey',
  'hotkey',
  'pasteText',
  'setValue'
]
const call = (name: string): Promise<unknown> => {
  const method = COMPUTER_METHODS.find((each) => each.name === `computer.${name}`)
  return Promise.resolve(method?.handler({ app: 'Some app' } as never, {} as never))
}
const windowOf = (pid: number): void =>
  void vi
    .mocked(sidecar.callComputerSidecarListWindows)
    .mockResolvedValue({ app: { pid } } as never)

beforeEach(() => void vi.resetAllMocks())

it.each(LOOKS_OR_ACTS)('%s cannot reach the window while a secret shows in it', async (name) => {
  closeOwnWindowWhen(() => true)
  windowOf(process.pid)
  await expect(call(name)).rejects.toMatchObject({ code: 'app_blocked' })
  expect(sidecar.callComputerSidecarSnapshot).not.toHaveBeenCalled()
  expect(sidecar.callComputerSidecarAction).not.toHaveBeenCalled()
  windowOf(process.pid + 1)
  await expect(call(name)).resolves.toBeUndefined()
})
