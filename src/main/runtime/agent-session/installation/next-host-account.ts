import type { NextAccount } from '#shared/agent-accounts/next-account'
import type { OrderedAccountProvider } from '#shared/agent-accounts/provider-account-order'
import type { AccountSwitchSettings } from '../../../providers/accounts/automatic-switch-reason'
import type { OrcaRuntimeService } from '../../orca-runtime'

/** The page's "next in line", from the decision a real switch makes. */
export async function nextHostAccount(
  runtime: OrcaRuntimeService,
  provider: OrderedAccountProvider
): Promise<NextAccount> {
  const { host, chatHost } = runtime.parts
  const { previewNextHostAccount } =
    await import('../../../providers/accounts/next-account-preview')
  const settings = (): AccountSwitchSettings => host.requireStore().getSettings()
  return previewNextHostAccount(provider, {
    settings,
    rateLimits: host.accounts.usageRateLimits(),
    launchEnv: { ...process.env, ...chatHost.structuredAgentLaunchEnv(provider, settings()) },
    hostLaunchHome: () => chatHost.structuredAccountHomes.resolve(provider, 'read'),
    now: Date.now()
  })
}
