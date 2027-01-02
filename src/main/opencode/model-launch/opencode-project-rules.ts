// The rules a project wrote for every agent. OpenCode skips them along with the project's settings.
import { access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import { isPathInsideOrEqual } from '#shared/file-access/cross-platform-path'
import { ancestry } from '../../native-chat/agent-model-catalog/agent-project-model-override'

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

const isOn = (env: Readonly<Record<string, string>>, name: string): boolean =>
  /^(1|true)$/i.test(readEnvironmentVariable(env, name)?.trim() ?? '')

/** The files OpenCode would read by itself: per folder AGENTS.md, else CLAUDE.md, from the chat's
 *  folder up to the home folder, or up to the repository for one that lies elsewhere. */
export async function openCodeProjectRules(input: {
  env: Readonly<Record<string, string>>
  homePath: string
  directory: string
}): Promise<string[]> {
  const { env, homePath, directory } = input
  if (
    isOn(env, 'OPENCODE_CONFIG_PROJECT_DISABLE') ||
    isOn(env, 'OPENCODE_DISABLE_PROJECT_CONFIG')
  ) {
    return []
  }
  const names =
    isOn(env, 'OPENCODE_DISABLE_CLAUDE_CODE') || isOn(env, 'OPENCODE_DISABLE_CLAUDE_CODE_PROMPT')
      ? ['AGENTS.md']
      : ['AGENTS.md', 'CLAUDE.md']
  const folders = ancestry(directory)
  const roots = await Promise.all(
    folders.map(async (folder) =>
      isPathInsideOrEqual(homePath, directory)
        ? folder === resolve(homePath)
        : (await exists(join(folder, '.git'))) || (await exists(join(folder, '.hg')))
    )
  )
  const last = roots.indexOf(true)
  const found = await Promise.all(
    folders.slice(0, last === -1 ? 1 : last + 1).map(async (folder) => {
      for (const name of names) {
        if (await exists(join(folder, name))) {
          return [join(folder, name)]
        }
      }
      return []
    })
  )
  return found.flat()
}
