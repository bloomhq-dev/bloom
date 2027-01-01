import type { OrcaVmRecipe } from '#shared/workspace-setup/orca-yaml-hook-types'
import { sandboxProviderIdOf } from '../sandbox-providers/sandbox-switch'
import { ShellRecipeDriver } from './shell-recipe-driver'

export type RecipeSteps = Pick<
  ShellRecipeDriver,
  'runCreate' | 'runSuspend' | 'runResume' | 'runDestroy'
>

/** Who carries out a recipe: the shell, or a provider that is built in. Decided by the recipe alone,
 *  so a machine made while the switch was on can still be deleted after it is turned off. */
export function recipeStepsFor(
  recipe: OrcaVmRecipe,
  repoPath: string,
  owner: { userDataPath: string; repoId?: string }
): RecipeSteps {
  const providerId = sandboxProviderIdOf(recipe)
  if (!providerId) {
    return new ShellRecipeDriver(recipe, repoPath)
  }
  const load = async (): Promise<RecipeSteps> => {
    const [{ SandboxRecipeRunner }, { getSandboxServices }, { sandboxProjectSteps }] =
      await Promise.all([
        import('../sandbox-providers/sandbox-recipe-runner'),
        import('../sandbox-providers/sandbox-services'),
        import('../sandbox-providers/sandbox-project-ready')
      ])
    return new SandboxRecipeRunner(
      recipe,
      repoPath,
      () => getSandboxServices(providerId, owner.userDataPath),
      owner.repoId,
      owner.repoId ? sandboxProjectSteps(owner.userDataPath, providerId, owner.repoId) : undefined
    )
  }
  return {
    runCreate: async (args) => (await load()).runCreate(args),
    runSuspend: async (args) => (await load()).runSuspend(args),
    runResume: async (args) => (await load()).runResume(args),
    runDestroy: async (args) => (await load()).runDestroy(args)
  }
}
