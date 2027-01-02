// The owner's switch for `orca mcp connect` that names no chat and no terminal: a program outside
// Bloom, such as Cursor. It is no agent Bloom started, so no bot's choices hold for it, and a bot can
// ask the same way.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as z from 'zod'
import { isFileMissing } from '#shared/errors/errno-code'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { readMcpAgentFiles } from '../../mcp-servers/mcp-host-list-file-reads'
import { serviceGateSource } from './service-gate-source'

const FileSchema = z.object({ on: z.boolean() })
const pathIn = (folder: string) => join(folder, 'outside-programs.json')

/** Undefined before it was ever set; off where it can't be read. */
function read(folder: string): boolean | undefined {
  try {
    return FileSchema.parse(JSON.parse(readFileSync(pathIn(folder), 'utf8'))).on
  } catch (error) {
    if (isFileMissing(error)) {
      return undefined
    }
    console.warn('[bot-services] whether programs outside Bloom may ask could not be read', error)
    return false
  }
}

export function setOutsidePrograms(on: boolean): void {
  const folder = serviceGateSource()?.folder()
  if (folder === undefined) {
    throw new Error('runtime_unavailable')
  }
  mkdirSync(folder, { recursive: true })
  writeFileAtomically(pathIn(folder), JSON.stringify({ on }), { mode: 0o600 })
}

/**
 * Whether they may ask. The first time it is on only for who already lets Bloom keep its services in
 * the file of Cursor or another agent, so nothing stops for them; that is written down once.
 */
export async function outsidePrograms(hostFolder?: string): Promise<boolean> {
  const folder = serviceGateSource()?.folder()
  if (folder === undefined) {
    return true
  }
  const known = read(folder)
  if (known !== undefined) {
    return known
  }
  const on = Object.values(await readMcpAgentFiles(hostFolder)).some(Boolean)
  // The owner may have set it while the file was read.
  const now = read(folder)
  if (now !== undefined) {
    return now
  }
  setOutsidePrograms(on)
  return on
}
