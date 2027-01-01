// The SSH gateway of the InstaBox stand-in: the token is the user name, no key is asked, and only a
// machine that is awake lets anyone in.
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { StandInMachines } from '../boxd/boxd-stand-in.test-fixture'
import { loadSsh2 } from '../../ssh/authentication/ssh2-module-load'

export async function startGateway(options: {
  machineOf: (token: string) => { id: string; state: string } | undefined
  home: (id: string) => string
  homeOnWire: string
  command: StandInMachines['command']
}): Promise<{ port: number; fingerprint: string; stop: () => Promise<void> }> {
  const { Server, utils } = loadSsh2()
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const hostKey = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString()
  const parsed = utils.parseKey(hostKey)
  if (parsed instanceof Error) {
    throw parsed
  }
  const digest = createHash('sha256').update(parsed.getPublicSSH()).digest('base64')
  const clients = new Set<{ end: () => unknown }>()

  const server = new Server({ hostKeys: [hostKey] }, (client) => {
    clients.add(client)
    let machine: { id: string; state: string } | undefined
    client.on('error', () => undefined)
    client.on('close', () => clients.delete(client))
    client.on('authentication', (attempt) => {
      machine = options.machineOf(attempt.username)
      if (machine?.state === 'running') {
        attempt.accept()
      } else {
        attempt.reject(['none'])
      }
    })
    client.on('session', (accept) => {
      accept().on('exec', (acceptExec, _reject, info) => {
        const channel = acceptExec()
        if (!machine) {
          channel.close()
          return
        }
        const real = options.home(machine.id)
        const { program, args, env } = options.command(
          machine.id,
          info.command.replaceAll(options.homeOnWire, real)
        )
        const child = spawn(program, args, { env, cwd: real })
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
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  return {
    port: (server.address() as AddressInfo).port,
    fingerprint: `SHA256:${digest.replace(/=+$/, '')}`,
    stop: () => {
      for (const client of clients) {
        client.end()
      }
      return new Promise((resolve) => server.close(() => resolve()))
    }
  }
}
