import type { OrcaVmRecipe } from '../../../shared/workspace-setup/orca-yaml-hook-types'
import { getApprovedPluginVmRecipes } from '../../plugins/contributions/plugin-approved-vm-recipes'
import type { PluginService } from '../../plugins/plugin-service'
import { sandboxProvidersEnabled, toSandboxRecipe } from '../../sandbox-providers/sandbox-switch'

/** Recipes that do not come from the project: from plugins, and the providers that are connected. */
export async function getInstalledVmRecipes(
  pluginService?: PluginService
): Promise<OrcaVmRecipe[]> {
  const fromPlugins = await getApprovedPluginVmRecipes(pluginService)
  if (!sandboxProvidersEnabled()) {
    return fromPlugins
  }
  const { listConnectedSandboxProviders } = await import('../../sandbox-providers/sandbox-services')
  return [...fromPlugins, ...(await listConnectedSandboxProviders()).map(toSandboxRecipe)]
}
