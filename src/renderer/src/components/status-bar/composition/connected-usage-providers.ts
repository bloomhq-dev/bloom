import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import type {
  ProviderRateLimits,
  RateLimitState
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { hasUsageData } from '#shared/agent-usage/display/usage-provider-windows'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import {
  isAntigravityStatusBarItemAvailable,
  isStatusBarItemAvailable,
  isZcodeStatusBarItemAvailable
} from './status-bar-agent-gating'
import {
  buildStatusBarUsageSettings,
  getVisibleUsageProvider,
  hasUsageProviderSettingsForProvider,
  type UsageProviderSettings
} from './status-bar-provider-visibility'

export type UsageOwnerFacts = {
  rateLimits: RateLimitState
  settings: GlobalSettings | null | undefined
  /** Detection and switches describe this computer, never another one. */
  remoteOwned: boolean
  isWslOwner: boolean
  detectedAgentIds: TuiAgent[] | null
}

/** Installed here, or signed in on another computer, is not connected on the computer shown. */
function isConnected(
  reading: ProviderRateLimits,
  { rateLimits }: UsageOwnerFacts,
  usageSettings: Partial<UsageProviderSettings>
): boolean {
  const metadata = reading.usageMetadata
  if (metadata?.ownerNotSetUp) {
    return metadata.ownerNotSetUp.kind === 'host-too-old'
  }
  // With tokens counted, an agent that is not there has spent nothing today.
  if (
    reading.status === 'unavailable' &&
    reading.apiSpend?.tokens === 0 &&
    !reading.apiSpend.costUsd &&
    !hasUsageData(reading) &&
    !hasUsageProviderSettingsForProvider(reading.provider, usageSettings)
  ) {
    return false
  }
  return (
    reading.provider !== 'antigravity' ||
    hasUsageData(reading) ||
    (rateLimits.antigravityAccounts?.length ?? 0) > 0 ||
    Boolean(metadata?.chatBilledMethod) ||
    (reading.updatedAt > 0 && metadata?.failureKind !== 'missing-credentials')
  )
}

/** Every agent connected on one computer: what the pop-up and the Stats & usage page both show. */
export function connectedUsageProviders(facts: UsageOwnerFacts): ProviderRateLimits[] {
  const { rateLimits, settings, remoteOwned, detectedAgentIds } = facts
  const usageSettings = buildStatusBarUsageSettings(facts)
  const visibleUsage = (
    id: ProviderRateLimits['provider'],
    limits: ProviderRateLimits | null | undefined
  ): ProviderRateLimits | null => getVisibleUsageProvider(id, limits, usageSettings)
  const disabledTuiAgents = remoteOwned ? undefined : settings?.disabledTuiAgents
  const cliUsage = (
    id: 'claude' | 'codex' | 'gemini' | 'kimi' | 'grok' | 'muse',
    limits: ProviderRateLimits | null | undefined
  ): ProviderRateLimits | null =>
    isStatusBarItemAvailable(id, detectedAgentIds, limits, disabledTuiAgents)
      ? visibleUsage(id, limits)
      : null
  const visibleAntigravity = visibleUsage('antigravity', rateLimits.antigravity)
  const antigravityAvailable = isAntigravityStatusBarItemAvailable(
    detectedAgentIds,
    visibleAntigravity,
    rateLimits.antigravityTarget,
    usageSettings.antigravityConfigured
  )
  const zcodeAvailable = isZcodeStatusBarItemAvailable(
    detectedAgentIds,
    rateLimits.zcodePlanApiKeyConfigured
  )
  return [
    cliUsage('claude', rateLimits.claude),
    cliUsage('codex', rateLimits.codex),
    cliUsage('gemini', rateLimits.gemini),
    antigravityAvailable ? visibleAntigravity : null,
    // Credentials establish usage for providers without a CLI check, even when the CLI is absent from PATH.
    visibleUsage('opencode-go', rateLimits.opencodeGo),
    cliUsage('kimi', rateLimits.kimi),
    visibleUsage('minimax', rateLimits.minimax),
    cliUsage('grok', rateLimits.grok),
    visibleUsage('cursor', rateLimits.cursor),
    visibleUsage('copilot', rateLimits.copilot),
    zcodeAvailable ? visibleUsage('zcode', rateLimits.zcode) : null,
    cliUsage('muse', rateLimits.muse),
    visibleUsage('deepseek', rateLimits.deepseek),
    visibleUsage('token-pass', rateLimits.tokenPass),
    visibleUsage('routerplus', rateLimits.routerPlus),
    visibleUsage('mistral-vibe', rateLimits.mistralVibe)
  ].filter((p): p is ProviderRateLimits => p !== null && isConnected(p, facts, usageSettings))
}
