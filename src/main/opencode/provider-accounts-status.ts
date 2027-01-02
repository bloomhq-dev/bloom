import { homedir } from 'node:os'
import { hasReachedAppVersion } from '#shared/app-lifecycle/identity/app-version'
import { FIREWORKS_NEXUS } from '#shared/inference-providers/inference-providers'
import type { ProviderAccountsStatus } from '#shared/inference-providers/provider-accounts'
import type { InferenceProvidersStatus } from '#shared/inference-providers/provider-keys'
import { resolveCommandOnLocalPath } from '../command-path/command-path-resolver'
import { probeOpenCodeCliVersion } from './model-launch/opencode-cli-version'
import { RULES_SINCE } from './model-launch/opencode-provider-start'
import { checkAccount, lastCheck, lastLimits } from '../inference-providers/checks/provider-check'
import { lastTests } from '../inference-providers/checks/provider-test'
import {
  keptAccounts,
  providerKeysStatus,
  readProviderKey
} from '../inference-providers/provider-key-store'
import { stoppedBy } from '../inference-providers/relay/provider-answer-book'
import { answerLimits } from '../inference-providers/relay/provider-answer-limits'
import { providerRelay } from '../inference-providers/relay/provider-relay'

/** OpenCode as a chat would start it: looked at, never installed or changed. */
async function openCodeHere(): Promise<ProviderAccountsStatus['openCode']> {
  const found = await Promise.all(
    ['opencode', 'opencode2'].map(async (command) => {
      const executablePath = await resolveCommandOnLocalPath(command, {
        env: process.env,
        cwd: homedir()
      }).catch(() => null)
      return executablePath
        ? {
            version: (
              await probeOpenCodeCliVersion({ executablePath, env: process.env, cwd: homedir() })
            ).version
          }
        : null
    })
  )
  const there = found.filter((each) => each !== null)
  const good = there.find(
    ({ version }) => version !== null && hasReachedAppVersion(version, RULES_SINCE)
  )
  return {
    state: good ? 'good' : there.length > 0 ? 'old' : 'missing',
    version: (good ?? there[0])?.version ?? null,
    needed: RULES_SINCE
  }
}

async function ultraFastUntilOf(
  accountId: string,
  providerId: string,
  key: 'saved' | 'none' | 'unreadable',
  check: boolean
): Promise<number | null> {
  if (providerId !== FIREWORKS_NEXUS.id || key !== 'saved') {
    return null
  }
  if (!check) {
    return providerRelay().ultraFast.until(accountId)
  }
  const secret = await readProviderKey(accountId).catch(() => null)
  return secret ? providerRelay().ultraFast.checkForSettings(accountId, secret) : null
}

/** `check`: also ask the providers, for free. Without it only what is known here. */
export async function inferenceProvidersStatus(check: boolean): Promise<InferenceProvidersStatus> {
  const kept = await keptAccounts()
  const [keys, openCode, tests] = await Promise.all([
    providerKeysStatus(),
    openCodeHere(),
    lastTests()
  ])
  const accounts = await Promise.all(
    kept.map(async (account) => {
      const { accountId } = account
      const found =
        account.key === 'saved' ? await (check ? checkAccount : lastCheck)(accountId) : null
      const left = account.key === 'saved' ? await lastLimits(accountId) : null
      const minute = answerLimits(accountId)
      const stop = await stoppedBy(accountId)
      const limits = [...(left?.limits ?? []), ...minute]
      const ultraFastUntil = await ultraFastUntilOf(
        accountId,
        account.providerId,
        account.key,
        check
      )
      return {
        ...account,
        health: found?.health ?? null,
        test: tests.get(accountId) ?? null,
        stopped: stop && { unproven: stop.unproven },
        limits:
          limits.length > 0
            ? { at: left && minute.length === 0 ? left.at : Date.now(), limits }
            : null,
        ultraFastUntil
      }
    })
  )
  return { ...keys, openCode, accounts }
}
