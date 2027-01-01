// What every maker of cloud machines has to answer for Bloom. Everything above this file is shared,
// so a new provider is one adapter plus one row in sandbox-provider-catalog.ts.
import type { Duplex } from 'node:stream'

export type SandboxProviderId = 'boxd' | 'instabox' | 'boat'

export type SandboxCapabilities = Readonly<{
  /** What is still there after sleep and wake: running programs too, or only the disk. */
  sleepKeeps: 'programs' | 'disk'
  /** The provider can delete a machine by itself at a set time, also when Bloom is gone. */
  deleteTimer: boolean
  /** Days a sleeping machine is kept for certain; null when it stays until someone deletes it. */
  sleepingKeptDays: number | null
  /** The provider can say what each machine has cost. */
  spend: boolean
  /** SSH ends inside the machine, so sshd has to be on it; else the provider's own gateway ends it. */
  needsSshd: boolean
}>

export type SandboxMachineState = 'starting' | 'running' | 'asleep' | 'failed'

export type SandboxMachine = {
  id: string
  name: string
  state: SandboxMachineState
  createdAt: number | null
  labels: Readonly<Record<string, string>>
}

/** A prepared machine that new ones start from. `ref` means something only to its own provider. */
export type SandboxBase = { ref: string }

export type SandboxCreateSpec = {
  /** Also the way back to a machine whose create call got no answer, so it is unique per machine. */
  name: string
  from: SandboxBase | null
  labels: Record<string, string>
  /** False: the machine gets no sign-ins of the account and cannot act on the account. */
  accountAccess: boolean
  /** Secrets kept at the provider that this machine may use, by name; Bloom never has their value. */
  secrets?: readonly string[]
  /** Deletes a half-made machine when Bloom stops before the create is finished. */
  deleteAfterSeconds: number
  sleepAfterIdleSeconds: number
  /** The cheapest size of the plan instead of the usual one; a copy keeps the size of its base. */
  smallest?: boolean
}

export type SandboxCommandResult = { stdout: string; stderr: string; exitCode: number }

export type SandboxSshAccess = {
  username: string
  /** The host's public key when the provider tells it over its own API; null means trust on first use. */
  hostKey: string | null
  /** When the provider tells only the fingerprint: `SHA256:...`. Another key is then refused. */
  hostKeyFingerprint?: string
} & (
  | { kind: 'address'; host: string; port: number }
  /** The provider has no address for a key of ours: SSH runs inside its command channel. */
  | { kind: 'stream'; open: () => Duplex }
)

export type SandboxSpend = {
  currency: 'EUR' | 'USD'
  /** Machine id to amount, in whole units of the currency. */
  byMachine: ReadonlyMap<string, number>
  total: number
}

/** What the plan of this key has room for, asked before anything is made. */
export type SandboxRoom = {
  plan: 'free' | 'paid'
  /** Every machine there, also the person's own. */
  machines: number
  /** Null when the plan has no limit. */
  maxMachines: number | null
  /** Creates and wakes together; null when it is too high to matter. */
  startsPerMinute: number | null
  smallest: { vcpus: number; memoryGiB: number; perHour: number; currency: 'EUR' | 'USD' }
}

export type SandboxProvider = {
  readonly id: SandboxProviderId
  readonly capabilities: SandboxCapabilities

  /** Who the key belongs to; throws `unauthorized` for a key that does not work. */
  account(): Promise<{ label: string }>
  /** Resolves once commands run. The same name twice gives the same machine, never a second one. */
  create(spec: SandboxCreateSpec, signal?: AbortSignal): Promise<SandboxMachine>
  /** By id or by name; null when it is gone. */
  find(idOrName: string): Promise<SandboxMachine | null>
  /** Only machines that carry every one of these labels. */
  list(labels: Record<string, string>): Promise<SandboxMachine[]>
  /** A machine that is already gone is fine. */
  remove(id: string): Promise<void>
  run(id: string, command: string, timeoutMs: number): Promise<SandboxCommandResult>
  /** Lets this public key in. After a wake the address or host key can be new, so it is asked again. */
  openSsh(id: string, publicKey: string): Promise<SandboxSshAccess>
  /** Present when SSH is a `stream`: the same way in again after a restart of Bloom, without a call. */
  reopenSsh?(id: string): () => Duplex
  sleep(id: string): Promise<void>
  wake(id: string): Promise<void>
  /** Keeps the state of a running machine under a name; the same name again replaces it. */
  saveBase(id: string, name: string, signal?: AbortSignal): Promise<SandboxBase>
  removeBase(base: SandboxBase): Promise<void>
  /** By the name it was saved under, also when the save got no answer; null when there is none. */
  findBase(name: string): Promise<SandboxBase | null>

  room?(): Promise<SandboxRoom>

  /** The names of the secrets the person keeps there, never a value. */
  secretNames?(): Promise<string[]>
  /** Holds off the provider's own sleep for this long; 0 lets go. Without it, Bloom's open line has to do. */
  keepAwake?(id: string, seconds: number): Promise<void>

  /** Present when `capabilities.deleteTimer`; null clears the timer. */
  setDeleteTimer?(id: string, seconds: number | null): Promise<void>
  /** Present when `capabilities.spend`. */
  spend?(since: Date): Promise<SandboxSpend>
  close?(): Promise<void>
}
