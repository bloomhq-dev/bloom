import { z } from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import {
  closePrivateTerminal,
  resizePrivateTerminal,
  runInPrivateTerminal,
  writePrivateTerminal
} from '../private-terminal/private-terminal'
import type { PrivateTerminalRunning } from '#shared/cloud-machines/private-terminal'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { isFullTrustUIRenderer } from './ui'

const size = () => ({
  cols: z.number().int().min(2).max(1000),
  rows: z.number().int().min(2).max(1000)
})
const Run = lazyZodSchema(() => z.object({ step: z.enum(['make', 'program', 'keep']), ...size() }))
const Write = lazyZodSchema(() => z.object({ id: z.string(), data: z.string().max(1_000_000) }))
const Resize = lazyZodSchema(() => z.object({ id: z.string(), ...size() }))

/** Only Bloom's own window on this computer: these have no method that an agent, phone or plugin could call. */
export function registerPrivateTerminalHandlers(
  ipc: IpcHandleRegistrar,
  onKept: () => Promise<void>
): void {
  const isOwnWindow = (event: Electron.IpcMainInvokeEvent): boolean =>
    isFullTrustUIRenderer(event.sender) && event.senderFrame === event.sender.mainFrame
  ipc.handle('privateTerminal:run', async (event, args: unknown): Promise<PrivateTerminalRunning> =>
    isOwnWindow(event)
      ? runInPrivateTerminal(event.sender, Run.parse(args), onKept)
      : { ok: false, why: 'Not from here.' }
  )
  ipc.handle('privateTerminal:write', (event, args: unknown): void => {
    // Not parsed aloud: an error would name what was typed.
    const asked = Write.safeParse(args)
    if (isOwnWindow(event) && asked.success) {
      writePrivateTerminal(event.sender, asked.data.id, asked.data.data)
    }
  })
  ipc.handle('privateTerminal:resize', (event, args: unknown): void => {
    if (isOwnWindow(event)) {
      const { id, cols, rows } = Resize.parse(args)
      resizePrivateTerminal(event.sender, id, cols, rows)
    }
  })
  ipc.handle('privateTerminal:close', (event): void => {
    if (isOwnWindow(event)) {
      closePrivateTerminal()
    }
  })
}
