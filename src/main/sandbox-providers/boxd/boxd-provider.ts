// boxd through its TypeScript SDK (gRPC). The CLI is not used: it rewrites ~/.ssh/config and starts
// a background agent on this Mac. Made from docs.boxd.sh and SDK 0.3.11; not yet run against boxd.
import type { Duplex } from 'node:stream'
import {
  APIConnectionError,
  AuthenticationError,
  Boxd,
  BoxdError,
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
  type Machine
} from '@boxd-sh/sdk'
import {
  EnvironmentProviderError,
  type EnvironmentProviderErrorCode
} from '../../environment-providers/environment-provider-driver'
import {
  buildOpenDoorCommand,
  DOOR_CONNECTION_COMMAND,
  parseOpenDoorOutput
} from '../machine-door-script'
import type {
  SandboxCreateSpec,
  SandboxMachine,
  SandboxMachineState,
  SandboxProvider
} from '../sandbox-provider'
import { duplexFromBoxdExec } from './boxd-command-stream'

const READY_TIMEOUT_MS = 90_000
const READY_POLL_MS = 50
const DOOR_TIMEOUT_MS = 20_000
const SNAPSHOT_TIMEOUT_MS = 180_000
const SNAPSHOT_POLL_MS = 500

export function createBoxdProvider(apiKey: string, baseURL?: string): SandboxProvider {
  // The SDK's update notice goes to stderr, where nobody reads it.
  process.env.BOXD_NO_UPDATE_NOTICE ??= '1'
  const boxd = new Boxd({ apiKey, ...(baseURL ? { baseURL } : {}) })

  const find = async (idOrName: string): Promise<SandboxMachine | null> => {
    try {
      return toSandboxMachine(await boxd.machines.get(idOrName))
    } catch (error) {
      if (error instanceof NotFoundError) {
        return null
      }
      throw toProviderError(error)
    }
  }

  const openStream = (id: string): Duplex =>
    duplexFromBoxdExec(
      boxd.machines.streamExec(id, { command: ['bash', '-c', DOOR_CONNECTION_COMMAND] })
    )

  const createOnce = async (spec: SandboxCreateSpec): Promise<string> => {
    const shared = {
      name: spec.name,
      labels: spec.labels,
      deleteAfter: spec.deleteAfterSeconds,
      ...(spec.accountAccess ? {} : { isolated: true })
    }
    try {
      const machine = spec.from
        ? await boxd.machines.create({ ...shared, fromSnapshot: spec.from.ref })
        : await boxd.machines.create(shared)
      return machine.id
    } catch (error) {
      // boxd has no idempotency key, but names are unique: a lost answer, or "taken" on a retry,
      // is this same machine when it carries this create's labels.
      if (error instanceof APIConnectionError || error instanceof ConflictError) {
        const existing = await find(spec.name).catch(() => null)
        if (existing && hasLabels(existing, spec.labels)) {
          return existing.id
        }
      }
      throw error
    }
  }

  return {
    id: 'boxd',
    capabilities: {
      sleepKeeps: 'programs',
      deleteTimer: true,
      sleepingKeptDays: null,
      spend: true,
      needsSshd: true
    },

    account: () =>
      translated(async () => {
        const account = await boxd.account.get()
        return { label: account.displayName ?? account.userId }
      }),

    create: (spec, signal) =>
      translated(async () => {
        const id = await createOnce(spec)
        signal?.throwIfAborted()
        await boxd.machines.setAutoHibernateTimeout(id, spec.sleepAfterIdleSeconds)
        const ready = await boxd.machines.waitUntilReady(id, {
          timeout: READY_TIMEOUT_MS,
          pollInterval: READY_POLL_MS
        })
        if (!spec.from) {
          // name.boxd.sh is open to the whole internet and forwards to whatever dev server runs.
          // Machines made from a snapshot keep this setting.
          await boxd.machines.proxies.setAuth(id, 'on')
        }
        return toSandboxMachine(ready)
      }),

    find,

    list: (labels) =>
      translated(async () => (await boxd.machines.list({ labels })).map(toSandboxMachine)),

    remove: (id) =>
      translated(async () => {
        try {
          await boxd.machines.delete(id)
        } catch (error) {
          if (!(error instanceof NotFoundError)) {
            throw error
          }
        }
      }),

    run: (id, command, timeoutMs) =>
      translated(async () => {
        const result = await boxd.machines.exec(id, {
          command: ['bash', '-c', command],
          timeout: timeoutMs
        })
        return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode }
      }),

    openSsh: (id, publicKey) =>
      translated(async () => {
        const result = await boxd.machines.exec(id, {
          command: ['bash', '-c', buildOpenDoorCommand(publicKey)],
          timeout: DOOR_TIMEOUT_MS
        })
        const door = result.exitCode === 0 ? parseOpenDoorOutput(result.stdout) : null
        if (!door) {
          throw new EnvironmentProviderError(
            'invalid_response',
            `The machine could not open its door for SSH. ${result.stderr.trim().slice(-300)}`.trim()
          )
        }
        return {
          kind: 'stream' as const,
          ...door,
          open: () => openStream(id)
        }
      }),

    reopenSsh: (id) => () => openStream(id),

    sleep: (id) => translated(async () => void (await boxd.machines.hibernate(id))),
    wake: (id) =>
      translated(async () => {
        await boxd.machines.wake(id)
        await boxd.machines.waitUntilReady(id, {
          timeout: READY_TIMEOUT_MS,
          pollInterval: READY_POLL_MS
        })
      }),

    saveBase: (id, name) =>
      translated(async () => {
        const saved = await boxd.snapshots.create(id, name)
        const deadline = Date.now() + SNAPSHOT_TIMEOUT_MS
        for (;;) {
          const version = (await boxd.snapshots.versions(name)).find(
            (candidate) => candidate.version === saved.version
          )
          if (version?.status === 'ready') {
            return { ref: name }
          }
          if (Date.now() > deadline) {
            throw new EnvironmentProviderError(
              'timeout',
              'boxd did not finish the snapshot in time.'
            )
          }
          await new Promise((resolve) => setTimeout(resolve, SNAPSHOT_POLL_MS))
        }
      }),

    removeBase: (base) =>
      translated(async () => {
        try {
          await boxd.snapshots.delete(base.ref)
        } catch (error) {
          if (!(error instanceof NotFoundError)) {
            throw error
          }
        }
      }),

    findBase: (name) =>
      translated(async () => {
        try {
          await boxd.snapshots.get(name)
          return { ref: name }
        } catch (error) {
          if (error instanceof NotFoundError) {
            return null
          }
          throw error
        }
      }),

    setDeleteTimer: (id, seconds) =>
      translated(async () => void (await boxd.machines.setDeleteAfter(id, seconds ?? 0))),

    spend: (since) =>
      translated(async () => {
        const usage = await boxd.orgs.usage({ since })
        return {
          currency: usage.currency.toLowerCase() === 'usd' ? ('USD' as const) : ('EUR' as const),
          byMachine: new Map(
            usage.machines.map((machine) => [machine.machineId, machine.costMicro / 1e6])
          ),
          total: usage.totalCostMicro / 1e6
        }
      }),

    close: async () => {
      await boxd.close()
    }
  }
}

const STATES: Record<string, SandboxMachineState> = {
  pending: 'starting',
  starting: 'starting',
  migrating: 'starting',
  running: 'running',
  suspended: 'asleep',
  hibernated: 'asleep',
  stopped: 'asleep'
}

function toSandboxMachine(machine: Machine): SandboxMachine {
  return {
    id: machine.id,
    name: machine.name,
    state: STATES[machine.status] ?? 'failed',
    createdAt: machine.createdAt?.getTime() ?? null,
    labels: machine.labels
  }
}

function hasLabels(machine: SandboxMachine, labels: Record<string, string>): boolean {
  return Object.entries(labels).every(([key, value]) => machine.labels[key] === value)
}

async function translated<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    throw toProviderError(error)
  }
}

function toProviderError(error: unknown): unknown {
  if (!(error instanceof BoxdError)) {
    return error
  }
  const code = codeFor(error)
  const words =
    error instanceof AuthenticationError
      ? 'This key is not accepted (any more). Make a new one there and connect again.'
      : error.message
  return new EnvironmentProviderError(code, words, error.reason ?? null)
}

function codeFor(error: BoxdError): EnvironmentProviderErrorCode {
  if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
    return 'unauthorized'
  }
  if (error instanceof NotFoundError) {
    return 'not_found'
  }
  if (error instanceof RateLimitError) {
    return 'limit_reached'
  }
  if (error instanceof ConflictError) {
    return 'conflict'
  }
  return error instanceof APIConnectionError ? 'unavailable' : 'invalid_request'
}
