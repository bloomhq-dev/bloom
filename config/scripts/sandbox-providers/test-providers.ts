import { createBoxdProvider } from '../../../src/main/sandbox-providers/boxd/boxd-provider'
import { createInstaboxProvider } from '../../../src/main/sandbox-providers/instabox/instabox-provider'
import type { SandboxProvider } from '../../../src/main/sandbox-providers/sandbox-provider'

export type TestProvider = {
  name: string
  keyVariable: string
  /** Everything that looks like this is taken out of the output, not only the key itself. */
  secrets: RegExp
  /** How many of our own machines there may be at once; the test itself needs one. */
  maxMachines: number
  smallest: boolean
  /** At most, for the size the test uses, when the provider cannot say it for this plan. */
  perHour: number
  symbol: string
  machinesPage: string
  connect: (key: string) => SandboxProvider
}

export const TEST_PROVIDERS: Record<string, TestProvider> = {
  boxd: {
    name: 'boxd',
    keyVariable: 'BOXD_TOKEN',
    secrets: /bxdm?_[A-Za-z0-9_-]+/g,
    maxMachines: 2,
    smallest: false,
    perHour: 0.18,
    symbol: '€',
    machinesPage: 'https://app.boxd.sh',
    connect: (key) => createBoxdProvider(key, process.env.BOXD_BASE_URL)
  },
  instabox: {
    name: 'InstaBox',
    keyVariable: 'INSTABOX_API_KEY',
    // Their SSH tokens are user names, so ssh and git can name them in an error.
    secrets: /(?:ibk|ibssh|iboa|ibor|ibsec)_[A-Za-z0-9_-]+/g,
    maxMachines: 1,
    smallest: true,
    perHour: 0.034,
    symbol: '$',
    machinesPage: 'https://dashboard.instabox.sh/machines',
    connect: (key) => createInstaboxProvider(key, { baseUrl: process.env.INSTABOX_BASE_URL })
  }
}
