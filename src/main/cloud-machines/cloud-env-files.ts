// Only after the person said so for this project: the `.env` files at the top of the project, which
// Git leaves out. They go over the machine's own SSH door and nowhere else.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { DOOR_HOST_ALIAS, type SandboxDoor } from '../sandbox-providers/sandbox-doors'

const ENV_FILE = /^\.env(\.[A-Za-z0-9_-]+)*$/

export async function copyEnvFiles(
  repoPath: string,
  door: SandboxDoor,
  projectRoot: string
): Promise<void> {
  const files = (await readdir(repoPath, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && ENV_FILE.test(entry.name))
    .map(({ name }) => name)
  for (const name of files) {
    const sent = await runProcess({
      program: 'ssh',
      args: [
        '-F',
        door.sshConfigFile,
        DOOR_HOST_ALIAS,
        `umask 077 && cat > '${projectRoot}/${name}'`
      ],
      env: process.env,
      input: await readFile(join(repoPath, name)),
      timeoutMs: 60_000
    })
    if (sent.code !== 0) {
      throw new Error(`${name} could not be copied to the machine.`)
    }
  }
}
