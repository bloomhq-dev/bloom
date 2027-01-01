// boat over its HTTP API. Thin: the calls come from https://docs.boat.dev/openapi/boat-v1.yaml and
// docs.boat.dev (December 2026) and have not run against boat.
import { EnvironmentProviderError } from '../../environment-providers/environment-provider-driver'
import { LABEL_MACHINE } from '../sandbox-machine-names'
import type { SandboxMachine, SandboxMachineState, SandboxProvider } from '../sandbox-provider'
import {
  createSandboxJsonApi,
  pollUntil,
  readNestedError,
  type SandboxJsonRequest
} from '../sandbox-json-api'

type BoatSandbox = {
  id: string
  name: string
  state: string
  labels: Record<string, string> | null
  createdAt: string | null
}

const START_TIMEOUT_MS = 120_000
const STOP_TIMEOUT_MS = 180_000
const COMMAND_MAX_SECONDS = 600
const SAVED_SNAPSHOT = 'snapshot:'
const STOPPED_MACHINE = 'machine:'

export function createBoatProvider(key: string, fetchImpl?: typeof fetch): SandboxProvider {
  const api = createSandboxJsonApi({
    baseUrl: 'https://boat.dev/api/v1',
    key,
    readError: readNestedError,
    fetchImpl
  })
  const call = async <T>(request: SandboxJsonRequest): Promise<T> => {
    const answer = await api<T>(request)
    if (answer === null) {
      throw new EnvironmentProviderError('invalid_response', 'boat sent an empty answer.')
    }
    return answer
  }

  const read = async (id: string): Promise<BoatSandbox | null> =>
    (
      await api<{ sandbox: BoatSandbox }>({
        method: 'GET',
        path: `/sandboxes/${id}`,
        missingIsNull: true
      })
    )?.sandbox ?? null

  const waitFor = (
    id: string,
    state: SandboxMachineState,
    timeoutMs: number,
    signal?: AbortSignal
  ) =>
    pollUntil(
      async () => {
        const sandbox = await read(id)
        const machine = sandbox ? toSandboxMachine(sandbox) : null
        if (!machine || machine.state === 'failed') {
          throw new EnvironmentProviderError(
            'unavailable',
            'boat could not start or stop this machine.'
          )
        }
        // `archiving` counts as asleep in the list, but its disk is not saved yet.
        return machine.state === state && sandbox?.state !== 'archiving' ? machine : null
      },
      { timeoutMs, intervalMs: 250, what: 'boat', signal }
    )

  const listAll = async (filter: Record<string, string>): Promise<SandboxMachine[]> => {
    const machines: SandboxMachine[] = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({ limit: '200', ...filter, ...(cursor ? { cursor } : {}) })
      const page: {
        sandboxes: BoatSandbox[]
        pageInfo: { nextCursor: string | null; hasMore: boolean }
      } = await call({ method: 'GET', path: `/sandboxes?${query}` })
      machines.push(...page.sandboxes.map(toSandboxMachine))
      cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null
    } while (cursor)
    return machines
  }

  const stop = async (id: string): Promise<void> => {
    await call({ method: 'POST', path: `/sandboxes/${id}/stop`, body: {} })
    await waitFor(id, 'asleep', STOP_TIMEOUT_MS)
  }

  const removeSandbox = async (id: string): Promise<void> => {
    await api({
      method: 'DELETE',
      path: `/sandboxes/${id}`,
      headers: { 'x-ascii-confirm-delete': id },
      missingIsNull: true
    })
  }

  return {
    id: 'boat',
    capabilities: {
      sleepKeeps: 'disk',
      deleteTimer: false,
      sleepingKeptDays: 14,
      spend: true,
      needsSshd: false
    },
    account: async () => {
      const { user } = await call<{ user: { login?: string; email?: string | null; id: string } }>({
        method: 'GET',
        path: '/me'
      })
      return { label: user.email ?? user.login ?? user.id }
    },
    create: async (spec, signal) => {
      const [kind, ref] = splitBase(spec.from?.ref)
      const body = {
        ...(kind === STOPPED_MACHINE ? {} : { name: spec.name }),
        labels: spec.labels,
        // boat stops at a set time, not after idle time: Bloom has to move it while an agent works.
        ttlSeconds: spec.sleepAfterIdleSeconds,
        ...(spec.accountAccess ? {} : { noEnv: true }),
        ...(kind === SAVED_SNAPSHOT ? { from: ref } : {})
      }
      const { sandbox } = await call<{ sandbox: BoatSandbox }>({
        method: 'POST',
        path: kind === STOPPED_MACHINE ? `/sandboxes/${ref}/fork` : '/sandboxes',
        headers: { 'idempotency-key': spec.name },
        body
      })
      return waitFor(sandbox.id, 'running', START_TIMEOUT_MS, signal)
    },
    find: async (idOrName) => {
      if (idOrName.startsWith('bx_')) {
        const sandbox = await read(idOrName)
        return sandbox ? toSandboxMachine(sandbox) : null
      }
      // A copy cannot be named when it is made, but it can carry labels.
      return (await listAll({ label: `${LABEL_MACHINE}=${idOrName}` }))[0] ?? null
    },
    list: async (labels) => {
      const entries = Object.entries(labels)
      const [first] = entries
      const machines = await listAll(first ? { label: `${first[0]}=${first[1]}` } : {})
      return machines.filter((machine) =>
        entries.every(([name, value]) => machine.labels[name] === value)
      )
    },
    remove: removeSandbox,
    run: async (id, command, timeoutMs) => {
      const result = await call<{ stdout: string; stderr: string; exitCode: number }>({
        method: 'POST',
        path: `/sandboxes/${id}/commands`,
        body: {
          command,
          timeoutSeconds: Math.min(COMMAND_MAX_SECONDS, Math.ceil(timeoutMs / 1000))
        },
        timeoutMs: timeoutMs + 65_000
      })
      return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode }
    },
    openSsh: async (id, publicKey) => {
      const access = await call<{
        machineIp: string | null
        sshEndpoint: string | null
        sshUser: string
        hostKey: string
      }>({ method: 'POST', path: `/sandboxes/${id}/sshkey`, body: { key: publicKey } })
      const split = access.sshEndpoint?.lastIndexOf(':') ?? -1
      const host = access.sshEndpoint ? access.sshEndpoint.slice(0, split) : access.machineIp
      if (!host) {
        throw new EnvironmentProviderError('invalid_response', 'boat gave no address for SSH.')
      }
      return {
        kind: 'address',
        host,
        port: access.sshEndpoint ? Number(access.sshEndpoint.slice(split + 1)) : 22,
        username: access.sshUser || 'user',
        hostKey: access.hostKey
      }
    },
    sleep: stop,
    wake: async (id) => {
      await call({ method: 'POST', path: `/sandboxes/${id}/resume`, body: {} })
      await waitFor(id, 'running', START_TIMEOUT_MS)
    },
    saveBase: async (id, name) => {
      try {
        await call({
          method: 'POST',
          path: '/saved-snapshots',
          headers: { 'idempotency-key': `${id}-${name}` },
          body: { sandboxId: id, name, exact: true }
        })
        return { ref: `${SAVED_SNAPSHOT}${name}` }
      } catch (error) {
        // Saved snapshots need the $100 plan. A stopped machine can be copied on every plan.
        if (error instanceof EnvironmentProviderError && error.reason === 'plan_required') {
          await stop(id)
          return { ref: `${STOPPED_MACHINE}${id}` }
        }
        throw error
      }
    },
    removeBase: async (base) => {
      const [kind, ref] = splitBase(base.ref)
      await (kind === STOPPED_MACHINE
        ? removeSandbox(ref)
        : api({ method: 'DELETE', path: `/saved-snapshots/${ref}`, missingIsNull: true }))
    },
    findBase: async (name) =>
      (await api({ method: 'GET', path: `/saved-snapshots/${name}`, missingIsNull: true }))
        ? { ref: `${SAVED_SNAPSHOT}${name}` }
        : null,
    spend: async () => {
      // Always this calendar month; boat has no other window on this call.
      const costs = await call<{
        dollars: number
        sandboxes: { id: string; cost?: { dollars?: number } }[]
      }>({ method: 'GET', path: '/sandboxes/costs' })
      return {
        currency: 'USD',
        byMachine: new Map(costs.sandboxes.map((each) => [each.id, each.cost?.dollars ?? 0])),
        total: costs.dollars
      }
    }
  }
}

function splitBase(ref: string | undefined): [kind: string, ref: string] {
  const end = ref ? ref.indexOf(':') + 1 : 0
  return ref ? [ref.slice(0, end), ref.slice(end)] : ['', '']
}

const STATES: Record<string, SandboxMachineState> = {
  provisioning: 'starting',
  provisioned: 'starting',
  cloning: 'starting',
  ready: 'running',
  idle: 'running',
  running: 'running',
  archiving: 'asleep',
  archived: 'asleep'
}

function toSandboxMachine(sandbox: BoatSandbox): SandboxMachine {
  return {
    id: sandbox.id,
    name: sandbox.name,
    state: STATES[sandbox.state] ?? 'failed',
    createdAt: sandbox.createdAt ? Date.parse(sandbox.createdAt) || null : null,
    labels: sandbox.labels ?? {}
  }
}
