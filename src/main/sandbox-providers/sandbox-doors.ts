// How this Mac reaches one machine over SSH: a config file only its owner can read, and for a
// provider with only a command channel a local socket that carries SSH through it. The provider key
// stays in this process; ssh itself never sees it.
import { createHash } from 'node:crypto'
import { access, chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'
import { pipeline } from 'node:stream'
import { runProcess } from '@orca/process-host'
import type { SandboxSshAccess } from './sandbox-provider'

export type SandboxDoor = {
  host: string
  port: number
  username: string
  identityFile: string
  proxyCommand?: string
  /** For git and ssh run by Bloom itself: `ssh -F <file> machine`. */
  sshConfigFile: string
}

export const DOOR_HOST_ALIAS = 'machine'
const STREAM_PORT = 22
const MAX_SOCKET_PATH_BYTES = 103
const LINE_KEPT_SECONDS = 120
const SSH_LINE_SUFFIX_BYTES = 17

type OpenDoor = { door: SandboxDoor; close: () => Promise<void> }

export class SandboxDoors {
  private readonly doors = new Map<string, OpenDoor>()

  /** `directory` must be short: a socket path on macOS holds at most 103 characters. */
  constructor(private readonly directory: string) {}

  /** One key pair per machine, made on this Mac; the private half never leaves it. */
  async publicKeyFor(machineName: string): Promise<string> {
    const file = this.path(machineName, 'key')
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    await chmod(this.directory, 0o700)
    await Promise.all([rm(file, { force: true }), rm(`${file}.pub`, { force: true })])
    const made = await runProcess({
      program: 'ssh-keygen',
      args: ['-q', '-t', 'ed25519', '-N', '', '-C', 'bloom', '-f', file],
      env: process.env,
      timeoutMs: 10_000
    })
    if (made.code !== 0) {
      throw new Error('Could not make an SSH key for this machine.')
    }
    return (await readFile(`${file}.pub`, 'utf8')).trim()
  }

  async open(machineName: string, access: SandboxSshAccess): Promise<SandboxDoor> {
    await this.closeSocket(machineName)
    const identityFile = this.path(machineName, 'key')
    const sshConfigFile = this.path(machineName, 'ssh')
    const knownHosts = this.path(machineName, 'hosts')
    const socket = access.kind === 'stream' ? this.path(machineName, 'sock') : null
    const server = access.kind === 'stream' && socket ? await listen(socket, access.open) : null
    const address =
      access.kind === 'address'
        ? { host: access.host, port: access.port }
        : { host: machineName, port: STREAM_PORT }
    const proxyCommand = socket ? proxyCommandFor(socket) : undefined
    const hostKey =
      access.hostKey ??
      (access.kind === 'address' && access.hostKeyFingerprint
        ? await hostKeyWithFingerprint(access.host, access.port, access.hostKeyFingerprint)
        : null)
    await writeFile(knownHosts, hostKey ? `${DOOR_HOST_ALIAS} ${hostKey}\n` : '', {
      mode: 0o600
    })
    await writeFile(
      sshConfigFile,
      [
        `Host ${DOOR_HOST_ALIAS}`,
        `  HostName ${address.host}`,
        `  Port ${address.port}`,
        `  User ${access.username}`,
        `  HostKeyAlias ${DOOR_HOST_ALIAS}`,
        `  IdentityFile "${identityFile}"`,
        '  IdentitiesOnly yes',
        `  UserKnownHostsFile "${knownHosts}"`,
        '  GlobalKnownHostsFile /dev/null',
        `  StrictHostKeyChecking ${hostKey ? 'yes' : 'accept-new'}`,
        '  BatchMode yes',
        '  ConnectTimeout 20',
        '  LogLevel ERROR',
        ...(proxyCommand ? [`  ProxyCommand ${proxyCommand}`] : []),
        // A new connection costs seconds at a far provider; git and ssh share one while it is in use.
        ...(process.platform === 'win32' || !this.lineFits(machineName)
          ? []
          : [
              '  ControlMaster auto',
              `  ControlPath "${this.path(machineName, 'line')}"`,
              `  ControlPersist ${LINE_KEPT_SECONDS}`
            ]),
        ''
      ].join('\n'),
      { mode: 0o600 }
    )
    const door: SandboxDoor = {
      ...address,
      username: access.username,
      identityFile,
      sshConfigFile,
      ...(proxyCommand ? { proxyCommand } : {})
    }
    this.doors.set(machineName, {
      door,
      close: server ? () => closeServer(server) : async () => {}
    })
    return door
  }

  /** After a restart of Bloom: the key and config files are still there, only the socket is gone. */
  async reopen(machineName: string, open: () => OpenStream | null): Promise<void> {
    const stream = open()
    if (!stream || this.doors.has(machineName)) {
      return
    }
    const socket = this.path(machineName, 'sock')
    const server = await listen(socket, stream)
    this.doors.set(machineName, {
      door: {
        host: machineName,
        port: STREAM_PORT,
        username: '',
        identityFile: this.path(machineName, 'key'),
        sshConfigFile: this.path(machineName, 'ssh'),
        proxyCommand: proxyCommandFor(socket)
      },
      close: () => closeServer(server)
    })
  }

  /** ssh makes it under a longer name first, and refuses to connect at all when that does not fit. */
  private lineFits(machineName: string): boolean {
    return (
      Buffer.byteLength(this.path(machineName, 'line')) + SSH_LINE_SUFFIX_BYTES <=
      MAX_SOCKET_PATH_BYTES
    )
  }

  get(machineName: string): SandboxDoor | null {
    return this.doors.get(machineName)?.door ?? null
  }

  /** Ends the connections, which is also what lets an idle machine fall asleep. */
  async closeSocket(machineName: string): Promise<void> {
    const open = this.doors.get(machineName)
    this.doors.delete(machineName)
    await this.closeLine(machineName)
    await open?.close()
  }

  private async closeLine(machineName: string): Promise<void> {
    const hasLine = await access(this.path(machineName, 'line')).then(
      () => true,
      () => false
    )
    if (hasLine) {
      await runProcess({
        program: 'ssh',
        args: ['-F', this.path(machineName, 'ssh'), '-O', 'exit', DOOR_HOST_ALIAS],
        env: process.env,
        timeoutMs: 5_000
      }).catch(() => undefined)
    }
  }

  async forget(machineName: string): Promise<void> {
    await this.closeSocket(machineName)
    await Promise.all(
      ['key', 'key.pub', 'ssh', 'hosts', 'sock', 'line'].map((kind) =>
        rm(this.path(machineName, kind), { force: true })
      )
    )
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.doors.keys()].map((name) => this.closeSocket(name)))
  }

  private path(machineName: string, kind: string): string {
    const short = createHash('sha256').update(machineName).digest('hex').slice(0, 12)
    return join(this.directory, `${short}.${kind}`)
  }
}

const gatewayKeys = new Map<string, string>()

/** A gateway's user name can be the secret itself, so an unknown host must never get to see it. */
async function hostKeyWithFingerprint(
  host: string,
  port: number,
  fingerprint: string
): Promise<string> {
  const plain = fingerprint.replace(/^SHA256:/, '').replace(/=+$/, '')
  const known = gatewayKeys.get(`${host}:${port}:${plain}`)
  if (known) {
    return known
  }
  const scan = await runProcess({
    program: 'ssh-keyscan',
    args: ['-T', '15', '-p', String(port), host],
    env: process.env,
    timeoutMs: 40_000
  })
  const keys = scan.stdout.split('\n').flatMap((line) => {
    const [name, type, blob] = line.split(' ')
    return name && !name.startsWith('#') && type && blob ? [{ type, blob }] : []
  })
  const match = keys.find(
    ({ blob }) =>
      createHash('sha256')
        .update(Buffer.from(blob, 'base64'))
        .digest('base64')
        .replace(/=+$/, '') === plain
  )
  if (!match) {
    throw new Error(
      keys.length === 0
        ? `The SSH address ${host} did not answer.`
        : `The SSH address ${host} has another key than the provider says, so Bloom did not connect.`
    )
  }
  const key = `${match.type} ${match.blob}`
  gatewayKeys.set(`${host}:${port}:${plain}`, key)
  return key
}

const proxyCommandFor = (socket: string): string => `/usr/bin/nc -U '${socket}'`

type OpenStream = Extract<SandboxSshAccess, { kind: 'stream' }>['open']
const connectionsOf = new WeakMap<Server, Set<Socket>>()

async function listen(path: string, open: OpenStream): Promise<Server> {
  if (Buffer.byteLength(path) > MAX_SOCKET_PATH_BYTES) {
    throw new Error('The folder for sandbox connections has too long a path for macOS.')
  }
  await rm(path, { force: true })
  const connections = new Set<Socket>()
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    connections.add(socket)
    socket.once('close', () => connections.delete(socket))
    // Opened per connection, so a listening door does not touch the machine or wake it.
    const remote = open()
    const drop = (): void => {
      socket.destroy()
      remote.destroy()
    }
    pipeline(socket, remote, (error) => error && drop())
    pipeline(remote, socket, drop)
  })
  connectionsOf.set(server, connections)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(path, resolve)
  })
  await chmod(path, 0o600)
  return server
}

function closeServer(server: Server): Promise<void> {
  for (const socket of connectionsOf.get(server) ?? []) {
    socket.destroy()
  }
  return new Promise((resolve) => server.close(() => resolve()))
}
