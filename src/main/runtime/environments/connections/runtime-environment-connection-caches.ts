import type { RemoteRuntimeRequestConnection } from '../../../../shared/remote-runtime/requests/remote-runtime-request-connection'
import type { PairedRuntimeConnection } from '../../../../shared/remote-runtime/pairing/paired-runtime-connection'
import type { RemoteRuntimeSharedControlConnection } from '../../../../shared/remote-runtime/control/remote-runtime-shared-control-connection'

export type CachedRuntimeConnection = {
  pairingKey: string
  connection: RemoteRuntimeRequestConnection
}

export type CachedSharedControlConnection = {
  pairingKey: string
  pairedConnection: PairedRuntimeConnection
  connection: RemoteRuntimeSharedControlConnection
  answeredAt: () => number | null
}

/** Each server's cached request and shared-control sockets, keyed by its resolved id. */
export const requestConnections = new Map<string, CachedRuntimeConnection>()
export const sharedControlConnections = new Map<string, CachedSharedControlConnection>()
