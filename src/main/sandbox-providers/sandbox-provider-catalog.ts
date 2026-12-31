import type { SandboxProvider, SandboxProviderId } from './sandbox-provider'

export type SandboxProviderEntry = Readonly<{
  id: SandboxProviderId
  name: string
  website: string
  /** Where a person makes a key, opened in the browser. */
  keyPage: string
  keyPrefix: string
  /** Loaded on first use: a provider's SDK must not cost start-up time. */
  connect: (key: string) => Promise<SandboxProvider>
}>

export const SANDBOX_PROVIDERS: readonly SandboxProviderEntry[] = [
  {
    id: 'boxd',
    name: 'boxd',
    website: 'https://boxd.sh',
    keyPage: 'https://app.boxd.sh/keys',
    keyPrefix: 'bxd_',
    connect: async (key) => (await import('./boxd/boxd-provider')).createBoxdProvider(key)
  },
  {
    id: 'boat',
    name: 'boat',
    website: 'https://boat.dev',
    keyPage: 'https://boat.dev/dashboard',
    keyPrefix: 'boat_',
    connect: async (key) => (await import('./boat/boat-provider')).createBoatProvider(key)
  },
  {
    id: 'instabox',
    name: 'InstaBox',
    website: 'https://instabox.sh',
    keyPage: 'https://dashboard.instabox.sh',
    keyPrefix: 'ibk_',
    connect: async (key) =>
      (await import('./instabox/instabox-provider')).createInstaboxProvider(key)
  }
]

export function getSandboxProviderEntry(id: SandboxProviderId): SandboxProviderEntry {
  const entry = SANDBOX_PROVIDERS.find((candidate) => candidate.id === id)
  if (!entry) {
    throw new Error(`Unknown sandbox provider: ${id}`)
  }
  return entry
}
