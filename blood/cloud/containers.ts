// Linux containers as the machines of the InstaBox stand-in, each with its own files and programs.
import { execFile } from 'node:child_process'
import { copyFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { StandInMachines } from '../../src/main/sandbox-providers/boxd/boxd-stand-in.test-fixture'

const IMAGE = 'bloom-cloud-machine:proof'
const LABEL = 'bloom-cloud-proof'
const docker = async (...args: string[]): Promise<string> =>
  (await promisify(execFile)('docker', args, { maxBuffer: 1 << 26 })).stdout.trim()

export async function containersAsMachines(run: string, cpus = 1) {
  const folder = mkdtempSync(path.join(tmpdir(), 'bloom-cloud-image-'))
  cpSync('blood/cloud/machine', folder, { recursive: true })
  copyFileSync(
    'tests/e2e/fixtures/structured-claude-stub.cjs',
    path.join(folder, 'claude-stub.cjs')
  )
  await docker('build', '-q', '-t', IMAGE, folder)
  rmSync(folder, { recursive: true, force: true })

  const label = `${LABEL}=${run}`
  const container = (id: string): string => `bloom-cloud-${run}-${id}`
  const saved = (name: string): string => `bloom-cloud-saved-${run}:${name.toLowerCase()}`
  const images = new Set<string>()
  const world: StandInMachines = {
    create: async (id, from) => {
      await docker(
        'run',
        '-d',
        '--init',
        `--name=${container(id)}`,
        `--label=${label}`,
        // A machine has a name of its own, and none of this computer's memory beyond this.
        `--hostname=${id.replace('_', '-')}`,
        '--memory=900m',
        `--cpus=${cpus}`,
        '--cpu-shares=256',
        from ? saved(from) : IMAGE,
        'sleep',
        'infinity'
      )
    },
    snapshot: async (id, name) => {
      await docker('commit', container(id), saved(name))
      images.add(saved(name))
    },
    remove: async (id) => void (await docker('rm', '-f', container(id))),
    sleep: async (id) => void (await docker('pause', container(id))),
    wake: async (id) => void (await docker('unpause', container(id))),
    command: (id, command) => ({
      program: 'docker',
      args: ['exec', '-i', container(id), 'bash', '-lc', command],
      cwd: '/'
    }),
    ownSshd: false,
    home: () => '/data/home'
  }
  return {
    world,
    left: async () =>
      (await docker('ps', '-aq', '--filter', `label=${label}`)).split('\n').filter(Boolean).length,
    read: (id: string, command: string) => docker('exec', container(id), 'bash', '-lc', command),
    clean: async () => {
      const left = (await docker('ps', '-aq', '--filter', `label=${label}`)).split('\n')
      if (left[0]) {
        await docker('rm', '-f', ...left)
      }
      for (const image of images) {
        await docker('rmi', '-f', image).catch(() => undefined)
      }
    }
  }
}
