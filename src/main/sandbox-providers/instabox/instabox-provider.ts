// InstaBox over its HTTP API, from https://api.instabox.sh/v1/openapi.json and instabox.sh/docs as
// they were on 1 January 2027. Tested against a stand-in; not yet run against InstaBox.
import { EnvironmentProviderError } from '../../environment-providers/environment-provider-driver'
import { LABEL_MACHINE } from '../sandbox-machine-names'
import type { SandboxMachine, SandboxMachineState, SandboxProvider } from '../sandbox-provider'
import { pollUntil, type SandboxJsonRequest } from '../sandbox-json-api'
import { createInstaboxCalls, type InstaboxOperation } from './instabox-calls'

type InstaboxMachine = {
  id: string
  name: string
  state: string
  metadata: Record<string, string> | null
  createdAt: string
}
type InstaboxSize = { vcpus: number; memMiB: number }
type InstaboxAccount = {
  userId: string | number
  login: string
  allowedSpecs?: InstaboxSize[]
  idleChoicesSeconds?: number[]
}
type InstaboxUsage = {
  machines: number
  org?: { id: string }
  limits: { maxMachines: number; unlimited?: string[] | null; orgSecrets?: boolean }
}
type InstaboxSnapshot = { id: string; name: string; status: string; error?: string }

const DEFAULT_SIZE: InstaboxSize = { vcpus: 4, memMiB: 8192 }
// List prices in dollars per hour; the API does not tell them.
const PER_VCPU_HOUR = 0.004
const PER_GIB_HOUR = 0.00225
const FREE_STARTS_PER_MINUTE = 3
const SNAPSHOT_TIMEOUT_MS = 15 * 60_000
const DELETE_TIMER_MIN_SECONDS = 60
const COMMAND_MAX_SECONDS = 600
const PAID_STARTS_PER_MINUTE = 30
const LEASE = 'bloom'
const LEASE_SECONDS = { min: 30, max: 3600 }

export function createInstaboxProvider(
  key: string,
  options: { baseUrl?: string; fetchImpl?: typeof fetch } = {}
): SandboxProvider {
  const { ask, change, settle } = createInstaboxCalls({
    key,
    baseUrl: options.baseUrl ?? 'https://api.instabox.sh/v1',
    fetchImpl: options.fetchImpl
  })
  const get = async <T>(path: string, signal?: AbortSignal): Promise<T> =>
    required(await ask<T>({ method: 'GET', path, signal }))

  let account: Promise<InstaboxAccount> | null = null
  const readAccount = (): Promise<InstaboxAccount> => {
    account ??= get<InstaboxAccount>('/me')
    account.catch(() => (account = null))
    return account
  }
  const readUsage = (): Promise<InstaboxUsage> => get<InstaboxUsage>('/usage')
  const sshTokens = new Map<string, string>()

  const operate = async (
    request: SandboxJsonRequest & { key?: string },
    signal?: AbortSignal
  ): Promise<InstaboxOperation> => {
    const operation = required(await change<InstaboxOperation>({ ...request, signal }))
    await settle(operation, signal)
    return operation
  }

  const listAll = async (labels: Record<string, string>): Promise<SandboxMachine[]> => {
    const machines: SandboxMachine[] = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) })
      for (const [name, value] of Object.entries(labels)) {
        query.append('metadata', `${name}:${value}`)
      }
      const page: { machines: InstaboxMachine[]; nextCursor: string | null } = await get(
        `/machines?${query}`
      )
      machines.push(
        ...page.machines.filter((machine) => machine.state !== 'deleted').map(toSandboxMachine)
      )
      cursor = page.nextCursor
    } while (cursor)
    // Checked here too: a filter that is not understood must not hand over someone else's machine.
    return machines.filter((machine) =>
      Object.entries(labels).every(([name, value]) => machine.labels[name] === value)
    )
  }

  const find = async (idOrName: string): Promise<SandboxMachine | null> => {
    if (!idOrName.startsWith('m_')) {
      return (await listAll({ [LABEL_MACHINE]: idOrName }))[0] ?? null
    }
    const machine = await ask<InstaboxMachine>({
      method: 'GET',
      path: `/machines/${idOrName}`,
      missingIsNull: true
    })
    return machine && machine.state !== 'deleted' ? toSandboxMachine(machine) : null
  }

  const remove = async (id: string): Promise<void> => {
    const operation = await change<InstaboxOperation>({
      method: 'DELETE',
      path: `/machines/${id}`,
      headers: { 'x-confirm-delete': id },
      missingIsNull: true
    })
    if (operation) {
      await settle(operation)
    }
    sshTokens.delete(id)
  }

  const findSnapshot = async (name: string): Promise<InstaboxSnapshot | null> =>
    (await get<{ snapshots: InstaboxSnapshot[] }>('/snapshots')).snapshots.find(
      (snapshot) => snapshot.name === name
    ) ?? null

  const run: SandboxProvider['run'] = async (id, command, timeoutMs) => {
    const result = required(
      await ask<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }>({
        method: 'POST',
        path: `/machines/${id}/exec`,
        body: {
          argv: ['bash', '-c', command],
          timeoutSeconds: Math.min(COMMAND_MAX_SECONDS, Math.ceil(timeoutMs / 1000))
        },
        // A machine that sleeps wakes first, which InstaBox lets take 45 seconds.
        timeoutMs: timeoutMs + 60_000
      })
    )
    if (result.timedOut) {
      throw new EnvironmentProviderError('timeout', 'The command on the machine took too long.')
    }
    return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode }
  }

  return {
    id: 'instabox',
    capabilities: {
      sleepKeeps: 'programs',
      deleteTimer: true,
      sleepingKeptDays: null,
      spend: true,
      needsSshd: false
    },
    account: async () => {
      const me = await readAccount()
      return { label: me.login || String(me.userId) }
    },
    room: async () => {
      const [me, usage] = await Promise.all([readAccount(), readUsage()])
      const maxMachines = usage.limits.unlimited?.includes('maxMachines')
        ? null
        : usage.limits.maxMachines
      // No field says which plan it is; only the free one holds a single machine, and costs nothing.
      const free = maxMachines !== null && maxMachines <= 1
      const size = smallestSize(me)
      const memoryGiB = size.memMiB / 1024
      return {
        plan: free ? 'free' : 'paid',
        machines: usage.machines,
        maxMachines,
        startsPerMinute: free ? FREE_STARTS_PER_MINUTE : PAID_STARTS_PER_MINUTE,
        smallest: {
          vcpus: size.vcpus,
          memoryGiB,
          perHour: free ? 0 : size.vcpus * PER_VCPU_HOUR + memoryGiB * PER_GIB_HOUR,
          currency: 'USD'
        }
      }
    },
    create: async (spec, signal) => {
      const me = await readAccount()
      const plain = {
        name: spec.name,
        metadata: spec.labels,
        ...(spec.from ? { snapshotId: spec.from.ref } : {}),
        deleteAfterSeconds: Math.max(DELETE_TIMER_MIN_SECONDS, spec.deleteAfterSeconds),
        // Neither of the account's two stores of sign-ins reaches a closed machine.
        ...(spec.accountAccess ? {} : { vault: false, secrets: spec.secrets ?? [] })
      }
      const idle = idleSeconds(me, spec.sleepAfterIdleSeconds)
      const wishes = {
        ...(idle === null ? {} : { autoSuspendAfterSeconds: idle }),
        // A snapshot holds its machine's size, and naming another one is refused.
        ...(spec.smallest && !spec.from ? smallestSize(me) : {})
      }
      const send = async (body: object, requestKey: string): Promise<InstaboxOperation> =>
        required(
          await change<InstaboxOperation>({
            method: 'POST',
            path: '/machines',
            key: requestKey,
            body,
            signal
          })
        )
      let operation: InstaboxOperation
      try {
        operation = await send({ ...plain, ...wishes }, spec.name)
      } catch (error) {
        // The plan has the last word on size and idle time; its own values always work.
        if (
          !(error instanceof EnvironmentProviderError && error.reason === 'spec_not_allowed') ||
          Object.keys(wishes).length === 0
        ) {
          throw error
        }
        operation = await send(plain, `${spec.name}-plain`)
      }
      try {
        await settle(operation, signal)
        const machine = await find(operation.machineId)
        if (!machine) {
          throw new EnvironmentProviderError('not_found', 'The new machine is already gone.')
        }
        return machine
      } catch (error) {
        // A failed start still takes the one place the free plan has.
        await remove(operation.machineId).catch(() => undefined)
        throw error
      }
    },
    find,
    list: listAll,
    remove,
    run,
    openSsh: async (id) => {
      // A background token exists for apps like this one: an open connection neither wakes the
      // machine nor keeps it awake. It is the SSH user name, so it is as secret as a password.
      const token = required(
        await ask<{
          id: string
          token: string
          host: string
          port: number
          hostKeyFingerprint: string
        }>({
          method: 'POST',
          path: `/machines/${id}/ssh-tokens`,
          body: { name: 'Bloom', background: true, noExpiry: true }
        })
      )
      const previous = sshTokens.get(id)
      sshTokens.set(id, token.id)
      if (previous) {
        await ask({
          method: 'DELETE',
          path: `/machines/${id}/ssh-tokens/${previous}`,
          missingIsNull: true
        }).catch(() => undefined)
      }
      return {
        kind: 'address',
        host: token.host,
        port: token.port,
        username: token.token,
        hostKey: null,
        hostKeyFingerprint: token.hostKeyFingerprint
      }
    },
    sleep: async (id) =>
      void (await operate({ method: 'POST', path: `/machines/${id}/suspend`, body: {} })),
    // Start, not resume: it also brings back a machine that their time limit stopped.
    wake: async (id) =>
      void (await operate({ method: 'POST', path: `/machines/${id}/start`, body: {} })),
    saveBase: async (id, name, signal) => {
      // A live snapshot leaves out what is still on its way to the disk.
      await run(id, 'sync', 60_000)
      signal?.throwIfAborted()
      const saved = required(
        await change<InstaboxSnapshot>({
          method: 'POST',
          path: `/machines/${id}/snapshots`,
          body: { name },
          signal
        })
      )
      await pollUntil(
        async () => {
          const current = await get<InstaboxSnapshot>(`/snapshots/${saved.id}`, signal)
          if (current.status === 'failed') {
            throw new EnvironmentProviderError(
              'unavailable',
              current.error ?? 'InstaBox could not save the prepared machine.'
            )
          }
          return current.status === 'ready' ? current : null
        },
        {
          timeoutMs: SNAPSHOT_TIMEOUT_MS,
          intervalMs: 1_000,
          what: 'Saving the prepared machine',
          signal
        }
      )
      return { ref: saved.id }
    },
    removeBase: async (base) => {
      await change({
        method: 'DELETE',
        path: `/snapshots/${base.ref}`,
        headers: { 'x-confirm-delete': base.ref },
        missingIsNull: true
      })
    },
    findBase: async (name) => {
      const snapshot = await findSnapshot(name)
      return snapshot ? { ref: snapshot.id } : null
    },
    secretNames: async () => {
      const { org } = await readUsage()
      const secrets = org
        ? await ask<{ items: { name: string }[] }>({
            method: 'GET',
            path: `/orgs/${org.id}/secrets`,
            missingIsNull: true
          })
        : null
      return (secrets?.items ?? []).map(({ name }) => name)
    },
    keepAwake: async (id, seconds) => {
      const path = `/machines/${id}/activity-leases/${LEASE}`
      await (seconds === 0
        ? ask({ method: 'DELETE', path, missingIsNull: true })
        : ask({
            method: 'PUT',
            path,
            body: {
              ttlSeconds: Math.min(LEASE_SECONDS.max, Math.max(LEASE_SECONDS.min, seconds))
            }
          }))
    },
    setDeleteTimer: async (id, seconds) => {
      await change({
        method: 'PATCH',
        path: `/machines/${id}`,
        headers: { 'x-confirm-delete': id },
        body: { deleteAfterSeconds: seconds ?? 0 }
      })
    },
    // List prices before the credit of a plan, so the bill is this or lower.
    spend: async (since) => {
      const byMachine = new Map<string, number>()
      let seen = 0
      let total = Infinity
      while (seen < total) {
        const page = await get<{
          total: number
          machines: { id: string; computeUSD: number; diskUSD: number; egressUSD: number }[]
        }>(
          `/usage/machines?${new URLSearchParams({
            from: since.toISOString(),
            limit: '100',
            offset: String(seen)
          })}`
        )
        for (const each of page.machines) {
          byMachine.set(
            each.id,
            (each.computeUSD ?? 0) + (each.diskUSD ?? 0) + (each.egressUSD ?? 0)
          )
        }
        seen += page.machines.length
        total = page.machines.length > 0 ? page.total : seen
      }
      const sum = [...byMachine.values()].reduce((left, right) => left + right, 0)
      return { currency: 'USD', byMachine, total: sum }
    }
  }
}

function required<T>(answer: T | null): T {
  if (answer === null) {
    throw new EnvironmentProviderError('invalid_response', 'InstaBox sent an empty answer.')
  }
  return answer
}

function smallestSize(me: InstaboxAccount): InstaboxSize {
  const [first = DEFAULT_SIZE, ...others] = me.allowedSpecs ?? []
  const smallest = others.reduce(
    (best, size) =>
      size.vcpus * PER_VCPU_HOUR + (size.memMiB / 1024) * PER_GIB_HOUR <
      best.vcpus * PER_VCPU_HOUR + (best.memMiB / 1024) * PER_GIB_HOUR
        ? size
        : best,
    first
  )
  return { vcpus: smallest.vcpus, memMiB: smallest.memMiB }
}

/** Whole minutes within what the plan offers; null when it offers no choice. */
function idleSeconds(me: InstaboxAccount, wanted: number): number | null {
  const choices = me.idleChoicesSeconds ?? []
  if (choices.length < 2) {
    return null
  }
  const clamped = Math.min(Math.max(...choices), Math.max(Math.min(...choices), wanted))
  return Math.round(clamped / 60) * 60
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
