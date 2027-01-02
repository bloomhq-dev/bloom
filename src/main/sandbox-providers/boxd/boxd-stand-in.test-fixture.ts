// A local stand-in for boxd, made from its documents and the message definitions inside its SDK, so
// the real SDK talks to it over real gRPC. A "machine" is a folder that acts as its home.
import { spawn } from 'node:child_process'
import { cp, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  Server,
  ServerCredentials,
  status,
  type ServerDuplexStream,
  type ServerUnaryCall,
  type sendUnaryData
} from '@grpc/grpc-js'
import { Duplex } from 'node:stream'
import { loadSsh2 } from '../../ssh/authentication/ssh2-module-load'

export const STAND_IN_KEY = 'bxd_stand_in'
const HOME = '/home/boxd'

type Codec = {
  encode: (value: unknown) => { finish: () => Uint8Array }
  decode: (value: Uint8Array) => Record<string, unknown>
  fromPartial: (value: unknown) => unknown
}
type Method = {
  name: string
  requestType: Codec
  responseType: Codec
  requestStream: boolean
  responseStream: boolean
}
type Chunk = { data: Uint8Array; stdin: boolean; command: string; vmId: string }

export type StandInMachine = {
  id: string
  name: string
  status: string
  labels: Record<string, string>
  isolated: boolean
  deleteAfterSecs: number
  hibernateAfterSecs: number
  proxyAuth: string
}
type StandInSnapshot = { name: string; labels: Record<string, string>; from: StandInMachine }

class Refusal extends Error {
  constructor(
    readonly code: status,
    message: string
  ) {
    super(message)
  }
}

/** Lets a script put real Linux machines behind the same stand-in. */
export type StandInMachines = {
  create: (id: string, fromSnapshot: string | null) => Promise<void>
  snapshot: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Null: this machine has no sshd of its own, the stand-in speaks SSH for it. */
  command: (
    id: string,
    command: string
  ) => { program: string; args: string[]; env?: NodeJS.ProcessEnv; cwd?: string }
  /** Stops and continues the programs, where a machine can. */
  sleep?: (id: string) => Promise<void>
  wake?: (id: string) => Promise<void>
  ownSshd: boolean
  home: (id: string) => string
}

export function foldersAsMachines(root: string): StandInMachines {
  const home = (id: string): string => join(root, 'machines', id)
  const saved = (name: string): string => join(root, 'snapshots', name)
  return {
    create: async (id, from) => {
      await (from
        ? cp(saved(from), home(id), { recursive: true, verbatimSymlinks: true })
        : mkdir(home(id), { recursive: true }))
    },
    snapshot: async (id, name) => {
      await rm(saved(name), { recursive: true, force: true })
      await cp(home(id), saved(name), { recursive: true, verbatimSymlinks: true })
    },
    remove: (id) => rm(home(id), { recursive: true, force: true }),
    command: (id, command) => ({
      program: 'bash',
      args: ['-c', command],
      env: { PATH: process.env.PATH, HOME: home(id), GIT_CONFIG_NOSYSTEM: '1' }
    }),
    ownSshd: false,
    home
  }
}

export async function startBoxdStandIn(world: StandInMachines) {
  const machines = new Map<string, StandInMachine>()
  const snapshots = new Map<string, StandInSnapshot>()
  const calls: string[] = []
  const failures = new Map<string, () => void>()
  let nextId = 0

  const need = (idOrName: unknown): StandInMachine => {
    const machine =
      machines.get(String(idOrName)) ??
      [...machines.values()].find((candidate) => candidate.name === idOrName)
    if (!machine) {
      throw new Refusal(status.NOT_FOUND, `machine '${String(idOrName)}' not found`)
    }
    return machine
  }
  const onWire = (machine: StandInMachine) => ({
    vmId: machine.id,
    name: machine.name,
    status: machine.status,
    labels: machine.labels,
    isolated: machine.isolated,
    createdAt: Math.floor(Date.now() / 1000),
    deleteAtMs: machine.deleteAfterSecs ? Date.now() + machine.deleteAfterSecs * 1000 : 0
  })
  const make = async (
    request: Record<string, unknown>,
    from: StandInSnapshot | null
  ): Promise<unknown> => {
    const name = String(request.name)
    if ([...machines.values()].some((machine) => machine.name === name)) {
      throw new Refusal(status.ALREADY_EXISTS, `name '${name}' is already taken`)
    }
    nextId += 1
    const machine: StandInMachine = {
      id: `vm-${nextId}`,
      name,
      status: 'running',
      labels: { ...from?.labels, ...(request.labels as Record<string, string>) },
      isolated: Boolean(request.isolated) || (from?.from.isolated ?? false),
      deleteAfterSecs: Number(request.deleteAfterSecs ?? 0),
      hibernateAfterSecs: 14_400,
      proxyAuth: from?.from.proxyAuth ?? 'inherit'
    }
    machines.set(machine.id, machine)
    await world.create(machine.id, from?.name ?? null)
    return { vmId: machine.id, name, status: 'pending', machine: onWire(machine) }
  }

  const answers: Record<string, (request: Record<string, unknown>) => unknown> = {
    whoami: () => ({ userId: 'usr_1', displayName: 'Stand-in' }),
    createVm: (request) => make(request, null),
    createVmFromSnapshot: (request) => {
      const snapshot = snapshots.get(String(request.snapshot))
      if (!snapshot) {
        throw new Refusal(status.NOT_FOUND, `snapshot '${String(request.snapshot)}' not found`)
      }
      return make(request, snapshot)
    },
    getVm: (request) => onWire(need(request.vmId)),
    listVms: (request) => ({
      vms: [...machines.values()]
        .filter((machine) =>
          (request.labelSelector as string[]).every((selector) => {
            const split = selector.indexOf('=')
            return machine.labels[selector.slice(0, split)] === selector.slice(split + 1)
          })
        )
        .map(onWire)
    }),
    destroyVm: async (request) => {
      const machine = need(request.vmId)
      machines.delete(machine.id)
      await world.remove(machine.id)
      return {}
    },
    hibernateVm: (request) => {
      need(request.vmId).status = 'hibernated'
      return {}
    },
    wakeVm: (request) => {
      need(request.vmId).status = 'running'
      return {}
    },
    setAutoHibernateTimeout: (request) => {
      need(request.vmId).hibernateAfterSecs = Number(request.timeoutSecs)
      return {}
    },
    setDeleteAfter: (request) => {
      need(request.vmId).deleteAfterSecs = Number(request.deleteAfterSecs)
      return { deleteAtMs: 0 }
    },
    setProxyAuth: (request) => {
      need(request.vm).proxyAuth = String(request.auth)
      return { auth: request.auth }
    },
    createSnapshot: async (request) => {
      const machine = need(request.vm)
      const name = String(request.name)
      await world.snapshot(machine.id, name)
      snapshots.set(name, { name, labels: machine.labels, from: { ...machine } })
      return { snapshotId: `snap-${name}`, name, version: 1, status: 'saving' }
    },
    getSnapshot: (request) => {
      const snapshot = snapshots.get(String(request.name))
      if (!snapshot) {
        throw new Refusal(status.NOT_FOUND, 'snapshot not found')
      }
      return { snapshot: { snapshotId: `snap-${snapshot.name}`, name: snapshot.name } }
    },
    listSnapshotVersions: (request) => ({
      name: request.name,
      versions: [{ version: 1, current: true, status: 'ready', storage: 'local' }]
    }),
    deleteSnapshot: (request) => {
      if (!snapshots.delete(String(request.name))) {
        throw new Refusal(status.NOT_FOUND, 'snapshot not found')
      }
      return {}
    },
    getOrgUsage: () => ({
      orgId: 'org_1',
      currency: 'eur',
      totalCostMicro: 1_250_000 * machines.size,
      vms: [...machines.values()].map((machine) => ({ vmId: machine.id, costMicro: 1_250_000 }))
    })
  }

  const exec = (call: ServerDuplexStream<Chunk, unknown>): void => {
    call.once('data', (first: Chunk) => {
      let machine: StandInMachine
      try {
        machine = need(first.vmId)
      } catch (error) {
        call.emit('error', { code: status.NOT_FOUND, details: String(error) })
        return
      }
      machine.status = 'running'
      calls.push(`exec ${first.command}`)
      const real = world.home(machine.id)
      const finish = (exitCode: number): void => {
        call.write({ exitCode })
        call.end()
      }
      if (!world.ownSshd && isDoor(first.command)) {
        void speakSsh(call, real, (command) => world.command(machine.id, command)).then(
          () => finish(0),
          () => finish(255)
        )
        return
      }
      const { program, args, env } = world.command(machine.id, first.command.replaceAll(HOME, real))
      const child = spawn(program, args, {
        env: env ?? process.env,
        cwd: world.ownSshd ? undefined : real,
        detached: true
      })
      call.on('data', (chunk: Chunk) => child.stdin.write(chunk.data))
      call.on('end', () => child.stdin.end())
      call.on('cancelled', () => {
        try {
          process.kill(-(child.pid ?? 0), 'SIGTERM')
        } catch {
          // It ended by itself.
        }
      })
      child.stdin.on('error', () => undefined)
      child.stdout.on('data', (data: Buffer) =>
        call.write({
          data: isDoor(first.command)
            ? data
            : Buffer.from(data.toString('latin1').replaceAll(real, HOME), 'latin1')
        })
      )
      child.stderr.on('data', (data: Buffer) => call.write({ data, isStderr: true }))
      child.on('close', (code) => finish(code ?? 137))
    })
  }

  const definitions = await loadDefinitions()
  const server = new Server()
  const implementation: Record<string, unknown> = {}
  const service: Record<string, unknown> = {}
  for (const [key, method] of Object.entries(definitions.methods)) {
    service[key] = {
      path: `/${definitions.fullName}/${method.name}`,
      requestStream: method.requestStream,
      responseStream: method.responseStream,
      requestSerialize: (value: unknown) => Buffer.from(method.requestType.encode(value).finish()),
      requestDeserialize: (value: Buffer) => method.requestType.decode(value),
      responseSerialize: (value: unknown) =>
        Buffer.from(method.responseType.encode(method.responseType.fromPartial(value)).finish()),
      responseDeserialize: (value: Buffer) => method.responseType.decode(value)
    }
    const answer = answers[key]
    if (key === 'exec') {
      implementation[key] = exec
    } else if (answer) {
      implementation[key] = (
        call: ServerUnaryCall<Record<string, unknown>, unknown>,
        reply: sendUnaryData<unknown>
      ): void => {
        if (call.metadata.get('authorization')[0] !== `Bearer ${STAND_IN_KEY}`) {
          reply({ code: status.UNAUTHENTICATED, details: 'invalid api key' })
          return
        }
        calls.push(key)
        void (async () => answer(call.request))().then(
          (value) => {
            const fail = failures.get(key)
            failures.delete(key)
            if (fail) {
              fail()
              reply({ code: status.UNAVAILABLE, details: 'connection lost' })
              return
            }
            reply(null, value)
          },
          (error: unknown) =>
            reply({
              code: error instanceof Refusal ? error.code : status.INTERNAL,
              details: error instanceof Error ? error.message : String(error)
            })
        )
      }
    }
  }
  server.addService(service as never, implementation as never)
  const port = await new Promise<number>((resolve, reject) =>
    server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, bound) =>
      error ? reject(error) : resolve(bound)
    )
  )
  return {
    url: `http://127.0.0.1:${port}`,
    machines,
    snapshots,
    calls,
    home: world.home,
    /** The call does its work and then its answer is lost, once. */
    loseAnswerOf: (method: string, then: () => void = () => undefined) =>
      failures.set(method, then),
    stop: () => server.forceShutdown()
  }
}

const isDoor = (command: string): boolean => command.includes('sshd') && command.includes(' -i ')

async function loadDefinitions(): Promise<{ fullName: string; methods: Record<string, Method> }> {
  // The SDK does not export its message definitions, so they are read next to its entry file.
  const definitions = new URL('./_generated/definitions.js', import.meta.resolve('@boxd-sh/sdk'))
  const module = await import(/* @vite-ignore */ definitions.href)
  return module.BoxdApiDefinition
}

/** What `sshd -i` does on a real machine, for a folder: its own host key, its own allowed key. */
async function speakSsh(
  call: ServerDuplexStream<Chunk, unknown>,
  home: string,
  commandFor: (command: string) => { program: string; args: string[]; env?: NodeJS.ProcessEnv }
): Promise<void> {
  // Listening before the first await: the call is flowing already and would drop what comes in.
  const wire = new Duplex({
    read() {},
    write(data: Buffer, _encoding, callback) {
      call.write({ data })
      callback()
    }
  })
  call.on('data', (chunk: Chunk) => wire.push(Buffer.from(chunk.data)))
  call.on('end', () => wire.push(null))
  call.on('cancelled', () => wire.destroy())
  const [hostKey, allowed] = await Promise.all([
    readFile(join(home, '.bloom-door/host')),
    readFile(join(home, '.bloom-door/keys'), 'utf8')
  ])
  const { Server: SshServer, utils } = await loadSsh2()
  const allowedKey = utils.parseKey(allowed.trim())
  if (allowedKey instanceof Error) {
    throw allowedKey
  }
  const server = new SshServer({ hostKeys: [hostKey] }, (client) => {
    client.on('error', () => undefined)
    client.on('authentication', (attempt) => {
      const good =
        attempt.method === 'publickey' &&
        attempt.key.data.equals(allowedKey.getPublicSSH()) &&
        (!attempt.signature ||
          allowedKey.verify(attempt.blob ?? Buffer.alloc(0), attempt.signature) === true)
      if (good) {
        attempt.accept()
      } else {
        attempt.reject(['publickey'])
      }
    })
    client.on('session', (accept) => {
      accept().on('exec', (acceptExec, _reject, info) => {
        const channel = acceptExec()
        const { program, args, env } = commandFor(info.command.replaceAll(HOME, home))
        const child = spawn(program, args, { env, cwd: home })
        channel.pipe(child.stdin)
        child.stdin.on('error', () => undefined)
        child.stdout.pipe(channel, { end: false })
        child.stderr.pipe(channel.stderr, { end: false })
        child.on('close', (code) => {
          channel.exit(code ?? 1)
          channel.end()
        })
      })
    })
  })
  server.injectSocket(wire as never)
  await new Promise<void>((resolve) => wire.once('close', resolve))
}
