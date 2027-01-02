import { managedAccount } from '#shared/inference-providers/inference-providers'
import type { AnswerRecord } from './relay/provider-answer-book'

/** What the provider said it cost, else its published price; null where neither is known. */
export function usedCost({
  accountId,
  use,
  asked,
  ultraFastPrice
}: Pick<AnswerRecord, 'accountId' | 'use' | 'asked' | 'ultraFastPrice'>): {
  usd: number
  reported: boolean
} | null {
  if (!use) {
    return null
  }
  if (use.costUsd !== null) {
    return { usd: use.costUsd, reported: true }
  }
  const managed = managedAccount(accountId)?.provider.managed
  const ultraFast = managed?.ultraFast
  const price =
    ultraFast && asked === ultraFast.id && ultraFastPrice === true
      ? ultraFast.price
      : managed?.models[0]?.price
  return price
    ? {
        usd:
          (use.input * price.input + use.cacheRead * price.cacheRead + use.output * price.output) /
          1e6,
        reported: false
      }
    : null
}
