import type { NextAccount } from '#shared/agent-accounts/next-account'
import type { OrderedAccountProvider } from '#shared/agent-accounts/provider-account-order'
import {
  isLegacyAgentSessionAccountHome,
  type AgentSessionAccountHome
} from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { isAutomaticSwitchingOn } from '#shared/settings/automatic-account-switching'
import { getClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'
import type { RateLimitService } from '../../rate-limits/service/rate-limit-service'
import { hasClaudeNonSubscriptionSettingsEnv, initialSwitchStop } from './account-recovery-history'
import { MANAGED_ACCOUNT_LANES } from './automatic-switch-adapter'
import { sameAutomaticSwitchSettings, type AccountSwitchSettings } from './automatic-switch-reason'
import { resolveNextHostAccount, type NextHostAccountResolution } from './next-account-resolution'
import { claudeRecoveryLogin } from './next-account-sign-in'

/** Claude's week of Fable is a limit of its own, so one answer has to hold for both. */
const DEMAND_MODELS: Record<OrderedAccountProvider, readonly (string | undefined)[]> = {
  claude: [undefined, 'claude-fable-5-2'],
  codex: [undefined]
}

function asNext(resolution: NextHostAccountResolution): NextAccount['next'] {
  if ('candidate' in resolution) {
    return { kind: 'account', accountId: resolution.candidate.id }
  }
  // A real switch reads these accounts once more before it gives up.
  return resolution.unread?.size || resolution.skipped?.some((s) => s.reason === 'couldNotCheck')
    ? { kind: 'unsure' }
    : {
        kind: 'none',
        skipped: (resolution.skipped ?? []).map(({ id, reason }) => ({ id, reason }))
      }
}

/** Asks the resolver a real switch uses, for work that is not there yet. Changes nothing. */
export async function previewNextHostAccount(
  provider: OrderedAccountProvider,
  deps: {
    settings: () => AccountSwitchSettings
    rateLimits: Pick<RateLimitService, 'cachedAccountUsage'> | null
    launchEnv: NodeJS.ProcessEnv
    hostLaunchHome: () => Promise<AgentSessionAccountHome | null>
    now: number
  }
): Promise<NextAccount> {
  const { launchEnv, now } = deps
  const settings = deps.settings()
  const lane = MANAGED_ACCOUNT_LANES[provider]
  const activeAccountId = lane.hostId(settings)
  const answer = (next: NextAccount['next']): NextAccount => ({ activeAccountId, next })
  if (
    !isAutomaticSwitchingOn(settings, provider) ||
    initialSwitchStop(provider, launchEnv, false) === 'external_login'
  ) {
    return answer({ kind: 'off' })
  }
  const active = lane.accounts(settings)?.find((account) => account.id === activeAccountId)
  const home = await deps.hostLaunchHome()
  if (!home || !isLegacyAgentSessionAccountHome(home) || (activeAccountId !== null && !active)) {
    return answer({ kind: 'unsure' })
  }
  if (provider === 'claude' && (await hasClaudeNonSubscriptionSettingsEnv(home.path))) {
    return answer({ kind: 'off' })
  }
  const router = provider === 'claude' ? getClaudeProfileRouter() : undefined
  const coveredBySystemDefault =
    active && router && !('managedHomePath' in active)
      ? (await claudeRecoveryLogin(router, launchEnv)(active)).covered
      : false
  const answers: NextAccount['next'][] = []
  for (const model of DEMAND_MODELS[provider]) {
    answers.push(
      asNext(
        await resolveNextHostAccount({
          provider,
          settings,
          observations: deps.rateLimits?.cachedAccountUsage(provider, true),
          cooldowns: settings.accountCooldowns?.[provider],
          launchEnv,
          activeAccount: { id: activeAccountId, home: home.path, coveredBySystemDefault },
          affectedChats: [{ accountHome: home, model }],
          skipHistoryCheck: true,
          recordsRenewed: true,
          now
        })
      )
    )
  }
  const [first] = answers
  const agree = answers.every(
    (other) =>
      other.kind === first.kind &&
      (other.kind !== 'account' ||
        (first.kind === 'account' && other.accountId === first.accountId))
  )
  return answer(
    agree && sameAutomaticSwitchSettings(provider, settings, deps.settings(), lane)
      ? first
      : { kind: 'unsure' }
  )
}
