// Which paired devices are the owner's own hands for the choices on the page Services. A command can
// make a pairing link, and a bot can run commands, so a device counts only when its link was made in a
// window of Bloom, when the owner allowed it there, or when it was here before the first bot.
// Kept beside the other choices, where an older version does not touch it.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as z from 'zod'
import type { BotServicesDevice } from '#shared/bots/services/bot-services'
import { isFileMissing } from '#shared/errors/errno-code'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { isPersonRpcCaller } from '../../runtime/rpc/callers/rpc-caller-identity'
import type { RpcContext } from '../../runtime/rpc/core'
import type { DeviceEntry } from '../../runtime/rpc/server/pairing/device-entry'

type Source = {
  devices: () => readonly DeviceEntry[]
  bots: () => readonly { createdAt: number }[]
  folder: string
}
const FileSchema = z.object({
  devices: z.record(z.string(), z.boolean()),
  /** Written once: a device from before it was here first, whichever bots go later. */
  firstBotAt: z.number().optional(),
  /** Links a command got, so a window that hands out the same one does not vouch for it. */
  toCommands: z.array(z.string()).optional()
})
type Kept = z.infer<typeof FileSchema>

let source: Source | null = null
let kept: Kept | null = null

export function configureOwnerDevices(from: Source): void {
  source = from
  kept = null
}

const pathIn = (folder: string) => join(folder, 'owner-devices.json')

function read(from: Source): Kept {
  if (!kept) {
    try {
      kept = FileSchema.parse(JSON.parse(readFileSync(pathIn(from.folder), 'utf8')))
    } catch (error) {
      const fresh = isFileMissing(error)
      if (!fresh) {
        console.warn('[bot-services] which devices may choose could not be read', error)
      }
      // A refusal may be lost with the file, so then no device was here first.
      kept = { devices: {}, ...(fresh ? {} : { firstBotAt: 0 }) }
    }
  }
  return kept
}

function save(from: Source, next: Kept): void {
  mkdirSync(from.folder, { recursive: true })
  writeFileAtomically(pathIn(from.folder), JSON.stringify(next), { mode: 0o600 })
  kept = next
}

function decide(from: Source, deviceId: string, may: boolean | undefined): void {
  const known = new Set(from.devices().map((device) => device.deviceId))
  const was = read(from)
  const devices = Object.fromEntries(
    Object.entries({ ...was.devices, [deviceId]: may }).filter(
      (entry): entry is [string, boolean] => entry[1] !== undefined && known.has(entry[0])
    )
  )
  const toCommands = was.toCommands?.filter((id) => known.has(id))
  save(from, { ...was, devices, ...(toCommands ? { toCommands } : {}) })
}

/** When the first bot came; without one every device is from before it. */
function firstBotAt(from: Source): number {
  const was = read(from)
  if (was.firstBotAt !== undefined) {
    return was.firstBotAt
  }
  const at = Math.min(...from.bots().map(({ createdAt }) => createdAt))
  if (Number.isFinite(at)) {
    save(from, { ...was, firstBotAt: at })
  }
  return at
}

/** When it first signed in; undefined for a link that says no more than when it was made. */
const firstSignIn = (device: DeviceEntry): number | undefined =>
  device.credentialKind === 'device-key' ? device.pairedAt : device.ticketFirstSeenAt

function isOwners(from: Source, deviceId: string): boolean {
  const devices = from.devices()
  const oldestBot = firstBotAt(from)
  let at: string | undefined = deviceId
  // A device key goes back to the link it came from, and a phone to the computer that passes it on.
  for (let steps = 0; at !== undefined && steps < 8; steps += 1) {
    const device = devices.find((each) => each.deviceId === at)
    if (!device) {
      return false
    }
    const decided = read(from).devices[at]
    if (decided !== undefined) {
      return decided
    }
    const first = firstSignIn(device)
    if (first !== undefined && first < oldestBot) {
      return true
    }
    at = device.parentDeviceId ?? device.forkedFrom
  }
  return false
}

/** Whether this call is the owner choosing: a window here, or a device that counts as theirs. */
export function mayChooseServices(context: Pick<RpcContext, 'caller' | 'plugin'>): boolean {
  const { caller } = context
  if (source) {
    // Also when a window asks: it may be about to remove the oldest bot.
    firstBotAt(source)
  }
  if (!caller || !isPersonRpcCaller(context)) {
    return false
  }
  return (
    caller.kind === 'desktop' ||
    (caller.kind === 'paired-device' && source !== null && isOwners(source, caller.deviceId))
  )
}

/** A link somebody asked for in a window of Bloom; one that was there already stays what it was. */
export function linkMadeInWindow(deviceId: string, askedAt: number): void {
  const device = source?.devices().find((each) => each.deviceId === deviceId)
  const given = source && read(source).toCommands?.includes(deviceId)
  if (source && device && device.pairedAt >= askedAt && !given) {
    decide(source, deviceId, true)
  }
}

/** A command got this link, so whoever uses it may be a bot, also when a window made it first. */
export function linkGivenToCommand(deviceId: string): void {
  if (!source) {
    return
  }
  const { toCommands = [], ...was } = read(source)
  if (!toCommands.includes(deviceId)) {
    save(source, { ...was, toCommands: [...toCommands, deviceId] })
  }
  if (was.devices[deviceId] !== undefined) {
    decide(source, deviceId, undefined)
  }
}

export function allowOwnerDevice(deviceId: string, may: boolean): void {
  if (!source?.devices().some((device) => device.deviceId === deviceId)) {
    throw new Error('device_not_found')
  }
  decide(source, deviceId, may)
}

/** The devices that signed in here, by the name they gave themselves. */
export function ownerDevices(callerId: string | null): BotServicesDevice[] {
  const from = source
  if (!from) {
    return []
  }
  const all = from.devices()
  const moved = new Set(all.map(({ forkedFrom }) => forkedFrom))
  return all
    .filter(
      (device) =>
        device.lastSeenAt > 0 &&
        device.ephemeral !== true &&
        device.parentDeviceId === undefined &&
        (!moved.has(device.deviceId) || device.servesSessionBrowsers === true)
    )
    .map((device) => ({
      id: device.deviceId,
      name: device.name,
      pairedAt: device.pairedAt,
      may: isOwners(from, device.deviceId),
      ...(device.deviceId === callerId ? { self: true as const } : {})
    }))
}
