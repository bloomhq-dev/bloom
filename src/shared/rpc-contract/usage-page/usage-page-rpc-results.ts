import type { UsagePageAnswer } from '../../usage-book/usage-page'

export type UsagePageRpcResults = {
  'usagePage.read': UsagePageAnswer
  'usagePage.setReading': { ok: true }
}
