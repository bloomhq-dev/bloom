// InstaBox over its HTTP API. Thin: the calls come from https://api.instabox.sh/v1/openapi.json and
// instabox.sh/docs (December 2026) and have not run against InstaBox.
import { randomUUID } from 'node:crypto'
import { EnvironmentProviderError } from '../../environment-providers/environment-provider-driver'
import { LABEL_MACHINE } from '../sandbox-machine-names'
import type { SandboxMachine, SandboxMachineState, SandboxProvider } from '../sandbox-provider'
import {
  createSandboxJsonApi,
  pollUntil,
  readNestedError,
  type SandboxJsonRequest
} from '../sandbox-json-api'

type InstaboxMachine = {
  id: string
  name: string
  state: string
  metadata: Record<string, string> | null
  createdAt: string
}
type InstaboxOperation = {
  id: string
  machineId: string
  state: 'queued' | 'running' | 'succeeded' | 'failed'
  error: { code: string; message: string } | null
}

const START_TIMEOUT_MS = 120_000
const SNAPSHOT_TIMEOUT_MS = 10 * 60_000
// The plan accepts whole minutes from 5 to 30 only.
const IDLE_MIN_SECONDS = 300
const IDLE_MAX_SECONDS = 1800
const DELETE_TIMER_MIN_SECONDS = 60

export function createInstaboxProvider(key: string, fetchImpl?: typeof fetch): SandboxProvider {
  const api = createSandboxJsonApi({
    baseUrl: 'https://api.instabox.sh/v1',
    key,
    readError: readNestedError,
    fetchImpl
  })
  const call = async <T>(request: SandboxJsonRequest): Promise<T> => {
    const answer = await api<T>(request)
    if (answer === null) {
      throw new EnvironmentProviderError('invalid_response', 'InstaBox sent an empty answer.')
    }
    return answer
  }
  const once = (value: string = randomUUID()) => ({ 'idempotency-key': value })

  const settle = (operation: InstaboxOperation, signal?: AbortSignal) =>
    pollUntil(
      async () => {
        const current = await call<InstaboxOperation>({
          method: 'GET',
          path: `/operations/${operation.id}?wait=25s`
        })
        if (current.state === 'failed') {
          throw new EnvironmentProviderError(
            'unavailable',
            current.error?.message ?? 'InstaBox could not finish this.',
            current.error?.code ?? null
          )
        }
        return current.state === 'succeeded' ? current : null
      },
      { timeoutMs: START_TIMEOUT_MS, intervalMs: 100, what: 'InstaBox', signal }
    )

  const lifecycle = async (id: string, verb: 'suspend' | 'resume') =>
    void (await settle(
      await call<InstaboxOperation>({
        method: 'POST',
        path: `/machines/${id}/${verb}`,
        headers: once(),
        body: {}
      })
    ))

  const listAll = async (labels: Record<string, string>): Promise<SandboxMachine[]> => {
    const machines: SandboxMachine[] = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) })
      for (const [name, value] of Object.entries(labels)) {
        query.append('metadata', `${name}=${value}`)
      }
      const page: { machines: InstaboxMachine[]; nextCursor: string | null } = await call({
        method: 'GET',
        path: `/machines?${query}`
      })
      machines.push(...page.machines.map(toSandboxMachine))
      cursor = page.nextCursor
    } while (cursor)
    return machines
  }

  const find = async (idOrName: string): Promise<SandboxMachine | null> => {
    if (!idOrName.startsWith('m_')) {
      return (await listAll({ [LABEL_MACHINE]: idOrName }))[0] ?? null
    }
    const machine = await api<InstaboxMachine>({
      method: 'GET',
      path: `/machines/${idOrName}`,
      missingIsNull: true
    })
    return machine && machine.state !== 'deleted' ? toSandboxMachine(machine) : null
  }

  return {
    id: 'instabox',
    capabilities: {
      sleepKeeps: 'programs',
      deleteTimer: true,
      sleepingKeptDays: null,
      spend: true
    },
    account: async () => {
      const me = await call<{ login?: string; email?: string; userId: string | number }>({
        method: 'GET',
        path: '/me'
      })
      return { label: me.email ?? me.login ?? String(me.userId) }
    },
    create: async (spec, signal) => {
      const operation = await call<InstaboxOperation>({
        method: 'POST',
        path: '/machines',
        headers: once(spec.name),
        body: {
          name: spec.name,
          metadata: spec.labels,
          ...(spec.from ? { snapshotId: spec.from.ref } : {}),
          autoSuspendAfterSeconds:
            Math.round(
              Math.min(IDLE_MAX_SECONDS, Math.max(IDLE_MIN_SECONDS, spec.sleepAfterIdleSeconds)) /
                60
            ) * 60,
          deleteAfterSeconds: Math.max(DELETE_TIMER_MIN_SECONDS, spec.deleteAfterSeconds),
          // The account's sign-ins only reach a machine that asks for them.
          vault: spec.accountAccess
        }
      })
      await settle(operation, signal)
      const machine = await find(operation.machineId)
      if (!machine) {
        throw new EnvironmentProviderError('not_found', 'The new machine is already gone.')
      }
      return machine
    },
    find,
    list: listAll,
    remove: async (id) => {
      const operation = await api<InstaboxOperation>({
        method: 'DELETE',
        path: `/machines/${id}`,
        headers: { ...once(), 'x-confirm-delete': id },
        missingIsNull: true
      })
      if (operation) {
        await settle(operation)
      }
    },
    run: (id, command, timeoutMs) =>
      call({
        method: 'POST',
        path: `/machines/${id}/exec`,
        body: { argv: ['bash', '-c', command], timeoutSeconds: Math.ceil(timeoutMs / 1000) },
        timeoutMs: timeoutMs + 5_000
      }),
    openSsh: async (id) => {
      // A background token exists for apps like this one: an open connection neither wakes the
      // machine nor keeps it awake. It is the SSH user name, so it is as secret as a password.
      const token = await call<{ token: string; host: string; port: number }>({
        method: 'POST',
        path: `/machines/${id}/ssh-tokens`,
        body: { name: 'Bloom', background: true, noExpiry: true }
      })
      return {
        kind: 'address',
        host: token.host,
        port: token.port,
        username: token.token,
        hostKey: null
      }
    },
    sleep: (id) => lifecycle(id, 'suspend'),
    wake: (id) => lifecycle(id, 'resume'),
    saveBase: async (id, name) => {
      const snapshot = await call<{ id: string }>({
        method: 'POST',
        path: `/machines/${id}/snapshots`,
        headers: once(),
        body: { name }
      })
      await pollUntil(
        async () => {
          const current = await call<{ status: string; error?: string }>({
            method: 'GET',
            path: `/snapshots/${snapshot.id}`
          })
          if (current.status === 'failed') {
            throw new EnvironmentProviderError(
              'unavailable',
              current.error ?? 'InstaBox could not save the prepared machine.'
            )
          }
          return current.status === 'ready' ? current : null
        },
        { timeoutMs: SNAPSHOT_TIMEOUT_MS, intervalMs: 1_000, what: 'Saving the prepared machine' }
      )
      return { ref: snapshot.id }
    },
    removeBase: async (base) => {
      await api({
        method: 'DELETE',
        path: `/snapshots/${base.ref}`,
        headers: { ...once(), 'x-confirm-delete': base.ref },
        missingIsNull: true
      })
    },
    setDeleteTimer: async (id, seconds) => {
      await call({
        method: 'PATCH',
        path: `/machines/${id}`,
        headers: { ...once(), 'x-confirm-delete': id },
        body: { deleteAfterSeconds: seconds ?? 0 }
      })
    },
    // List prices before the credit of a plan, so the bill is this or lower.
    spend: async (since) => {
      const byMachine = new Map<string, number>()
      let seen = 0
      let total = Infinity
      while (seen < total) {
        const page = await call<{
          total: number
          machines: { id: string; computeUSD: number; diskUSD: number; egressUSD: number }[]
        }>({
          method: 'GET',
          path: `/usage/machines?${new URLSearchParams({
            from: since.toISOString(),
            limit: '100',
            offset: String(seen)
          })}`
        })
        for (const each of page.machines) {
          byMachine.set(each.id, each.computeUSD + each.diskUSD + each.egressUSD)
        }
        total = page.machines.length > 0 ? page.total : seen
        seen += page.machines.length
      }
      const sum = [...byMachine.values()].reduce((left, right) => left + right, 0)
      return { currency: 'USD', byMachine, total: sum }
    }
  }
}

const STATES: Record<string, SandboxMachineState> = {
  creating: 'starting',
  starting: 'starting',
  resuming: 'starting',
  running: 'running',
  suspending: 'asleep',
  suspended: 'asleep',
  stopping: 'asleep',
  stopped: 'asleep'
}

function toSandboxMachine(machine: InstaboxMachine): SandboxMachine {
  return {
    id: machine.id,
    name: machine.name,
    state: STATES[machine.state] ?? 'failed',
    createdAt: Date.parse(machine.createdAt) || null,
    labels: machine.metadata ?? {}
  }
}
