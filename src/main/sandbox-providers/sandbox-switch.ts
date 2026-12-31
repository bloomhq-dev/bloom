import type { OrcaVmRecipe } from '../../shared/workspace-setup/orca-yaml-hook-types'
import type { SandboxProviderEntry } from './sandbox-provider-catalog'
import type { SandboxProviderId } from './sandbox-provider'

const COMMAND_PREFIX = 'bloom-sandbox:'
const IDS: readonly SandboxProviderId[] = ['boxd', 'boat', 'instabox']

/** Off unless asked for: the prototype has no UI and has not met a real provider yet. */
export function sandboxProvidersEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BLOOM_SANDBOX_PROVIDERS === '1'
}

/** A built-in provider in the shape of a recipe, so "Run on", records and clean-up stay one path.
 *  An older Bloom that meets such a record fails to run the command and keeps the row listed. */
export function toSandboxRecipe(entry: Pick<SandboxProviderEntry, 'id' | 'name'>): OrcaVmRecipe {
  const step = (name: string): string => `${COMMAND_PREFIX}${entry.id}:${name}`
  return {
    id: `sandbox-${entry.id}`,
    name: entry.name,
    create: step('create'),
    suspend: step('suspend'),
    resume: step('resume'),
    destroy: step('destroy')
  }
}

export function sandboxProviderIdOf(
  recipe: Pick<OrcaVmRecipe, 'create'>
): SandboxProviderId | null {
  if (!recipe.create.startsWith(COMMAND_PREFIX)) {
    return null
  }
  const id = recipe.create.slice(COMMAND_PREFIX.length).split(':')[0]
  return IDS.find((candidate) => candidate === id) ?? null
}
