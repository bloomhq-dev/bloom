// A local stand-in for InstaBox, made from its OpenAPI file and documents of 1 January 2027: the
// HTTP API with its refusals, and the SSH gateway. It is as strict as they say they are, so a field
// or header they would refuse fails here too. A "machine" is a folder that acts as its home.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { StandInMachines } from '../boxd/boxd-stand-in.test-fixture'
import {
  CREATE_FIELDS,
  knownFields,
  Refusal,
  refused,
  needsKey,
  SIZES,
  type Body,
  type InstaboxStandInMachine,
  type Operation,
  type Plan,
  type Reply,
  type Snapshot
} from './instabox-shapes.test-fixture'
import { startGateway } from './instabox-gateway.test-fixture'

export const INSTABOX_STAND_IN_KEY = `ibk_${'a'.repeat(52)}`
const HOME = '/data/home'

export async function startInstaboxStandIn(world: StandInMachines, plan: Plan = 'free') {
  const machines = new Map<string, InstaboxStandInMachine>()
  const gone = new Map<string, InstaboxStandInMachine>()
  const snapshots = new Map<string, Snapshot>()
  const operations = new Map<string, Operation>()
  const answered = new Map<string, { request: string; reply: Reply }>()
  const calls: string[] = []
  const starts: number[] = []
  const settings = {
    plan,
    startMs: 20,
    saveMs: 20,
    startsPerMinute: 1000,
    failNextStart: false,
    fingerprint: null as string | null,
    secretNames: [] as string[],
    keyWorks: true,
    /** A far gateway: a door of the script's own in front of it. */
    sshPort: null as number | null
  }
  const lose = new Set<string>()
  let nextId = 0

  const need = (id: string): InstaboxStandInMachine => {
    const machine = machines.get(id)
    if (!machine) {
      throw new Refusal(404, 'not_found', 'no sandbox with this ID')
    }
    return machine
  }
  const busy = (machineId: string): Operation | undefined =>
    [...operations.values()].find(
      (operation) => operation.machineId === machineId && operation.state === 'running'
    )
  const operate = (machineId: string, work: () => Promise<void>): Reply => {
    const active = busy(machineId)
    if (active) {
      throw new Refusal(409, 'operation_conflict', 'another operation is running', {
        operationId: active.id
      })
    }
    const operation: Operation = {
      id: `op_${randomUUID()}`,
      machineId,
      state: 'running',
      error: null,
      done: Promise.resolve()
    }
    operation.done = work().then(
      () => {
        operation.state = 'succeeded'
      },
      (error: unknown) => {
        operation.state = 'failed'
        operation.error = { code: 'no_capacity', message: String((error as Error).message) }
      }
    )
    operations.set(operation.id, operation)
    return { status: 202, body: onWire(operation) }
  }
  const onWire = ({ done: _done, ...operation }: Operation) => operation
  const countStart = (): void => {
    const now = Date.now()
    if (starts.filter((time) => now - time < 60_000).length >= settings.startsPerMinute) {
      throw new Refusal(429, 'rate_limited', 'starts per minute limit reached', {
        retryable: true,
        retryAfterSeconds: 1
      })
    }
    starts.push(now)
  }
  const confirmed = (request: IncomingMessage, id: string, name: string): void => {
    const value = request.headers['x-confirm-delete']
    if (value !== id && value !== name) {
      throw new Refusal(409, 'delete_confirmation_required', `send X-Confirm-Delete: ${id}`)
    }
  }
  const show = ({ tokens: _tokens, size, ...machine }: InstaboxStandInMachine) => ({
    ...machine,
    spec: { ...size, persistentDiskGiB: 20 }
  })

  const create = (body: Body): Reply => {
    knownFields(body, CREATE_FIELDS)
    const name = String(body.name)
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) {
      throw new Refusal(400, 'bad_request', 'invalid name')
    }
    if (settings.plan === 'free' && machines.size >= 1) {
      throw new Refusal(
        429,
        'quota_exceeded',
        'sandbox limit reached (1 of 1) on the free plan: delete a sandbox or upgrade'
      )
    }
    if ([...machines.values()].some((machine) => machine.name === name)) {
      throw new Refusal(409, 'operation_conflict', 'this name is taken')
    }
    const idle = body.autoSuspendAfterSeconds
    if (idle !== undefined && settings.plan === 'free' && idle !== 1800) {
      throw new Refusal(403, 'spec_not_allowed', 'the free plan pauses after 30 minutes')
    }
    if (
      idle !== undefined &&
      (Number(idle) % 60 !== 0 || Number(idle) < 300 || Number(idle) > 1800)
    ) {
      throw new Refusal(400, 'bad_request', 'autoSuspendAfterSeconds: 300 to 1800, whole minutes')
    }
    const deadline = Number(body.deleteAfterSeconds ?? 0)
    if (deadline !== 0 && (deadline < 60 || deadline > 86_400)) {
      throw new Refusal(400, 'bad_request', 'deleteAfterSeconds: 60 to 86400')
    }
    const snapshot = body.snapshotId ? snapshots.get(String(body.snapshotId)) : null
    if (body.snapshotId && snapshot?.status !== 'ready') {
      throw new Refusal(404, 'not_found', 'no such snapshot')
    }
    const [vcpus = 4, memMiB = 8192] =
      body.vcpus === undefined
        ? snapshot
          ? [snapshot.size.vcpus, snapshot.size.memMiB]
          : [4, 8192]
        : [Number(body.vcpus), Number(body.memMiB)]
    if (
      !SIZES[settings.plan].some(([cpu, memory]) => cpu === vcpus && memory === memMiB) ||
      (snapshot && snapshot.size.vcpus !== vcpus)
    ) {
      throw new Refusal(400, 'spec_not_allowed', 'this size is not offered')
    }
    for (const secret of (body.secrets as string[] | undefined) ?? []) {
      if (!settings.secretNames.includes(secret)) {
        throw new Refusal(400, 'bad_request', `no secret named ${secret}`)
      }
    }
    countStart()
    nextId += 1
    const machine: InstaboxStandInMachine = {
      id: `m_${nextId}`,
      name,
      state: 'creating',
      metadata: (body.metadata as Record<string, string>) ?? {},
      createdAt: new Date().toISOString(),
      deleteAfterSeconds: deadline,
      size: { vcpus, memMiB },
      tokens: new Map(),
      closed: body.vault === false && Array.isArray(body.secrets) && body.secrets.length === 0,
      secrets: (body.secrets as string[] | undefined) ?? [],
      leaseSeconds: null
    }
    machines.set(machine.id, machine)
    return operate(machine.id, async () => {
      await world.create(machine.id, snapshot?.id ?? null)
      await sleep(settings.startMs)
      if (settings.failNextStart) {
        settings.failNextStart = false
        machine.state = 'error'
        throw new Error('no server has room for this sandbox')
      }
      machine.state = 'running'
    })
  }

  const exec = async (machine: InstaboxStandInMachine, body: Body): Promise<Reply> => {
    if (machine.state !== 'running') {
      throw new Refusal(409, 'machine_not_running', 'the sandbox is paused')
    }
    const argv = body.argv as string[]
    const command = argv.map((part) => `'${part.replaceAll("'", "'\\''")}'`).join(' ')
    const result = await runIn(machine, command)
    return {
      status: 200,
      body: { ...result, timedOut: false, truncated: false }
    }
  }
  const runIn = (
    machine: InstaboxStandInMachine,
    command: string
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> =>
    new Promise((resolve) => {
      const real = world.home(machine.id)
      const { program, args, env, cwd } = world.command(machine.id, command.replaceAll(HOME, real))
      const child = spawn(program, args, { env, cwd: cwd ?? real })
      const out: Buffer[] = []
      const err: Buffer[] = []
      child.stdout.on('data', (data: Buffer) => out.push(data))
      child.stderr.on('data', (data: Buffer) => err.push(data))
      child.stdin.end()
      // Theirs answers when the command exits, also when it left something running.
      child.on('exit', (code) =>
        setTimeout(
          () =>
            resolve({
              stdout: Buffer.concat(out).toString('utf8').replaceAll(real, HOME),
              stderr: Buffer.concat(err).toString('utf8').replaceAll(real, HOME),
              exitCode: code ?? 137
            }),
          5
        )
      )
    })

  const route = async (request: IncomingMessage, url: URL, body: Body): Promise<Reply> => {
    const [, , kind = '', id = '', verb = '', extra = ''] = url.pathname.split('/')
    const method = request.method ?? 'GET'
    const at = `${method} ${kind}${id ? '/id' : ''}${verb && kind === 'machines' ? `/${verb}` : ''}`
    calls.push(at)
    switch (at) {
      case 'GET me':
        return {
          status: 200,
          body: {
            userId: 7,
            login: 'stand-in@example.com',
            allowedSpecs: SIZES[settings.plan].map(([vcpus, memMiB]) => ({ vcpus, memMiB })),
            ...(settings.plan === 'free'
              ? { fixedAutoSuspendSeconds: 1800 }
              : { idleChoicesSeconds: [300, 600, 900, 1800] })
          }
        }
      case 'GET usage':
        return {
          status: 200,
          body: {
            machines: machines.size,
            org: { id: 'org_1' },
            snapshots: snapshots.size,
            limits: {
              maxMachines: settings.plan === 'free' ? 1 : 500,
              maxSnapshots: settings.plan === 'free' ? 5 : 0,
              unlimited: settings.plan === 'free' ? [] : ['maxSnapshots']
            }
          }
        }
      case 'GET usage/id': {
        const all = [...gone.values(), ...machines.values()]
        const offset = Number(url.searchParams.get('offset') ?? 0)
        const page = all.slice(offset, offset + Number(url.searchParams.get('limit') ?? 20))
        return {
          status: 200,
          body: {
            total: all.length,
            machines: page.map((machine) => ({
              id: machine.id,
              name: machine.name,
              computeUSD: 0.001,
              diskUSD: 0,
              egressUSD: 0
            }))
          }
        }
      }
      case 'GET machines': {
        const terms = url.searchParams.getAll('metadata').map((term) => {
          const split = term.indexOf(':')
          if (split < 1) {
            throw new Refusal(400, 'bad_request', 'metadata is key:value')
          }
          return [term.slice(0, split), term.slice(split + 1)] as const
        })
        return {
          status: 200,
          body: {
            machines: [...machines.values()]
              .filter((machine) => terms.every(([name, value]) => machine.metadata[name] === value))
              .map(show),
            nextCursor: null
          }
        }
      }
      case 'POST machines':
        return create(body)
      case 'GET machines/id':
        return { status: 200, body: show(need(id)) }
      case 'PATCH machines/id': {
        knownFields(body, ['deleteAfterSeconds'])
        const machine = need(id)
        if (body.deleteAfterSeconds !== 0) {
          confirmed(request, machine.id, machine.name)
        }
        machine.deleteAfterSeconds = Number(body.deleteAfterSeconds)
        return { status: 200, body: show(machine) }
      }
      case 'DELETE machines/id': {
        const machine = need(id)
        confirmed(request, machine.id, machine.name)
        return operate(machine.id, async () => {
          machine.state = 'deleting'
          for (const snapshot of snapshots.values()) {
            if (snapshot.from === machine.id && snapshot.status === 'pending') {
              snapshot.status = 'failed'
              snapshot.error = 'the machine was deleted before its disks were saved'
            }
          }
          await sleep(5)
          machines.delete(machine.id)
          gone.set(machine.id, machine)
          await world.remove(machine.id)
        })
      }
      case 'POST machines/id/suspend': {
        knownFields(body, [])
        const machine = need(id)
        return operate(machine.id, async () => {
          await sleep(5)
          machine.state = 'suspended'
          gateway.drop(machine.id)
          await world.sleep?.(machine.id)
        })
      }
      case 'POST machines/id/start': {
        const machine = need(id)
        countStart()
        return operate(machine.id, async () => {
          await sleep(settings.startMs)
          if (machine.state === 'suspended') {
            await world.wake?.(machine.id)
          }
          machine.state = 'running'
        })
      }
      case 'POST machines/id/exec':
        return exec(need(id), body)
      case 'POST machines/id/ssh-tokens': {
        const machine = need(id)
        const token = `ibssh_${randomUUID().replaceAll('-', '')}`
        const tokenId = `st_${randomUUID()}`
        machine.tokens.set(tokenId, token)
        return {
          status: 201,
          body: {
            id: tokenId,
            name: body.name,
            machineId: id,
            host: '127.0.0.1',
            port: settings.sshPort ?? gateway.port,
            token,
            command: `ssh -p ${gateway.port} ${token}@127.0.0.1`,
            hostKeyFingerprint: settings.fingerprint ?? gateway.fingerprint
          }
        }
      }
      case 'DELETE machines/id/ssh-tokens':
        need(id).tokens.delete(extra)
        return { status: 204 }
      case 'GET orgs/id':
        return { status: 200, body: { items: settings.secretNames.map((name) => ({ name })) } }
      case 'PUT machines/id/activity-leases': {
        const machine = need(id)
        knownFields(body, ['ttlSeconds'])
        machine.leaseSeconds = Number(body.ttlSeconds)
        return { status: 200, body: { id: extra, machineId: id } }
      }
      case 'DELETE machines/id/activity-leases':
        need(id).leaseSeconds = null
        return { status: 204 }
      case 'POST machines/id/snapshots': {
        knownFields(body, ['name'])
        const machine = need(id)
        if (machine.state !== 'running') {
          throw new Refusal(409, 'operation_conflict', 'resume the sandbox first')
        }
        const snapshot: Snapshot = {
          id: `sn_${randomUUID()}`,
          name: String(body.name),
          status: 'pending',
          from: machine.id,
          size: machine.size
        }
        snapshots.set(snapshot.id, snapshot)
        void sleep(settings.saveMs).then(async () => {
          if (snapshot.status === 'pending' && machines.has(machine.id)) {
            await world.snapshot(machine.id, snapshot.id)
            snapshot.status = 'ready'
          }
        })
        return { status: 202, body: snapshot }
      }
      case 'GET snapshots':
        return { status: 200, body: { snapshots: [...snapshots.values()] } }
      case 'GET snapshots/id': {
        const snapshot = snapshots.get(id)
        if (!snapshot) {
          throw new Refusal(404, 'not_found', 'no such snapshot')
        }
        return { status: 200, body: snapshot }
      }
      case 'DELETE snapshots/id': {
        const snapshot = snapshots.get(id)
        if (!snapshot) {
          throw new Refusal(404, 'not_found', 'no such snapshot')
        }
        confirmed(request, snapshot.id, snapshot.name)
        snapshots.delete(id)
        return { status: 204 }
      }
      case 'GET operations/id': {
        const operation = operations.get(id)
        if (!operation) {
          throw new Refusal(404, 'not_found', 'no such operation')
        }
        await Promise.race([operation.done, sleep(50)])
        return { status: 200, body: onWire(operation) }
      }
      default:
        throw new Refusal(404, 'not_found', `no route ${at}`)
    }
  }

  const answer = async (request: IncomingMessage): Promise<Reply> => {
    const url = new URL(request.url ?? '/', 'http://stand-in')
    const chunks: Buffer[] = []
    for await (const chunk of request) {
      chunks.push(chunk as Buffer)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    const key = request.headers['idempotency-key']
    const what = `${request.method} ${url.pathname} ${text}`
    try {
      if (
        !settings.keyWorks ||
        request.headers.authorization !== `Bearer ${INSTABOX_STAND_IN_KEY}`
      ) {
        throw new Refusal(401, 'invalid_key', 'this API key does not exist')
      }
      if (needsKey(request.method ?? 'GET', url.pathname)) {
        if (typeof key !== 'string') {
          throw new Refusal(400, 'bad_request', 'Idempotency-Key is required')
        }
        const before = answered.get(key)
        if (before) {
          if (before.request !== what) {
            throw new Refusal(409, 'idempotency_conflict', 'key used for another request')
          }
          return before.reply
        }
      }
      const reply = await route(request, url, text ? JSON.parse(text) : {})
      if (typeof key === 'string') {
        answered.set(key, { request: what, reply })
      }
      return reply
    } catch (error) {
      const refusal = error instanceof Refusal ? error : new Refusal(500, 'internal', String(error))
      const reply = refused(refusal)
      if (typeof key === 'string' && refusal.code !== 'idempotency_conflict') {
        answered.set(key, { request: what, reply })
      }
      return reply
    }
  }

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const route = `${request.method} ${(request.url ?? '').split('/')[2]?.split('?')[0]}`
    void answer(request).then((reply) => {
      if (lose.delete(route)) {
        request.socket.destroy()
        return
      }
      response.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers })
      response.end(reply.body === undefined ? undefined : JSON.stringify(reply.body))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  const gateway = await startGateway({
    machineOf: (token) =>
      [...machines.values()].find((machine) => [...machine.tokens.values()].includes(token)),
    home: world.home,
    homeOnWire: HOME,
    command: world.command
  })

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    machines,
    snapshots,
    calls,
    settings,
    home: world.home,
    gateway,
    /** The next call like `POST machines` does its work, and then its answer is lost. */
    loseAnswerOf: (route: string) => lose.add(route),
    stop: async () => {
      server.closeAllConnections()
      await Promise.all([new Promise((resolve) => server.close(resolve)), gateway.stop()])
    }
  }
}
