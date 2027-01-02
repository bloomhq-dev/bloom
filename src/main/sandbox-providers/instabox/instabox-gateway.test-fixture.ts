// The SSH gateway of the InstaBox stand-in: the token is the user name, no key is asked, and only a
// machine that is awake lets anyone in.
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { StandInMachines } from '../boxd/boxd-stand-in.test-fixture'
import type { ServerChannel } from 'ssh2'
import { loadSsh2 } from '../../ssh/authentication/ssh2-module-load'

export async function startGateway(options: {
  machineOf: (token: string) => { id: string; state: string } | undefined
  home: (id: string) => string
  homeOnWire: string
  command: StandInMachines['command']
}): Promise<{
  port: number
  fingerprint: string
  /** Lines ever opened, and open now. */
  lines: { opened: number; open: () => number }
  drop: (machineId: string) => void
  stop: () => Promise<void>
}> {
  const { Server, utils } = loadSsh2()
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const hostKey = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString()
  const parsed = utils.parseKey(hostKey)
  if (parsed instanceof Error) {
    throw parsed
  }
  const digest = createHash('sha256').update(parsed.getPublicSSH()).digest('base64')
  const clients = new Map<{ end: () => unknown }, string>()
  const lines = { opened: 0, open: () => clients.size }
  const run = (machineId: string, command: string, channel: ServerChannel): void => {
    const real = options.home(machineId)
    const { program, args, env, cwd } = options.command(
      machineId,
      command.replaceAll(options.homeOnWire, real)
    )
    const child = spawn(program, args, { env, cwd: cwd ?? real })
    channel.pipe(child.stdin)
    child.stdin.on('error', () => undefined)
    channel.on('close', () => child.kill())
    child.stdout.pipe(channel, { end: false })
    child.stderr.pipe(channel.stderr, { end: false })
    child.on('close', (code) => {
      channel.exit(code ?? 1)
      channel.end()
    })
  }

  const server = new Server({ hostKeys: [hostKey] }, (client) => {
    lines.opened += 1
    let machine: { id: string; state: string } | undefined
    client.on('error', () => undefined)
    client.on('close', () => clients.delete(client))
    client.on('authentication', (attempt) => {
      machine = options.machineOf(attempt.username)
      if (machine?.state === 'running') {
        clients.set(client, machine.id)
        attempt.accept()
      } else {
        attempt.reject(['none'])
      }
    })
    client.on('session', (accept) => {
      const session = accept()
      session.on('exec', (acceptExec, _reject, info) => {
        if (machine) {
          run(machine.id, info.command, acceptExec())
        }
      })
      session.on('subsystem', (acceptSubsystem, reject, info) => {
        if (machine && info.name === 'sftp') {
          run(machine.id, 'exec /usr/lib/openssh/sftp-server', acceptSubsystem())
        } else {
          reject()
        }
      })
    })
    // Only a machine with programs of its own has something to forward to, and socat in it.
    client.on('tcpip', (accept, _reject, info) => {
      if (!machine) {
        return
      }
      const channel = accept()
      const { program, args, env, cwd } = options.command(
        machine.id,
        `exec socat - TCP:${info.destIP}:${info.destPort}`
      )
      const child = spawn(program, args, { env, cwd: cwd ?? options.home(machine.id) })
      channel.pipe(child.stdin)
      child.stdin.on('error', () => undefined)
      child.stdout.pipe(channel)
      channel.on('close', () => child.kill())
      channel.on('error', () => child.kill())
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  return {
    port: (server.address() as AddressInfo).port,
    fingerprint: `SHA256:${digest.replace(/=+$/, '')}`,
    lines,
    drop: (machineId) => {
      for (const [client, of] of clients) {
        if (of === machineId) {
          client.end()
        }
      }
    },
    stop: () => {
      for (const client of clients.keys()) {
        client.end()
      }
      return new Promise((resolve) => server.close(() => resolve()))
    }
  }
}
