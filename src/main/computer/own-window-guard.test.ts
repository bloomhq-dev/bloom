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
const call = async (name: string): Promise<unknown> => {
  const method = COMPUTER_METHODS.find((each) => each.name === `computer.${name}`)
  if (!method) {
    throw new Error(`No method ${name}`)
  }
  return Reflect.apply(method.handler, undefined, [{ app: 'Some app' }, {}])
}
const windowOf = (pid: number): void =>
  void vi.mocked(sidecar.callComputerSidecarListWindows).mockResolvedValue({
    app: { name: 'Some app', bundleId: null, pid },
    windows: []
  })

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
