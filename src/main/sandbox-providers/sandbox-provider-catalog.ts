import { CLOUD_KEYS } from '#shared/cloud-machines/cloud-keys'
import type { SandboxProvider, SandboxProviderId } from './sandbox-provider'

/** For trying Bloom against the local stand-in; never another computer, as the key goes along. */
function standInUrl(url: string | undefined): string | undefined {
  return url && /^http:\/\/127\.0\.0\.1:\d+(\/v1)?$/.test(url) ? url : undefined
}

export type SandboxProviderEntry = Readonly<{
  id: SandboxProviderId
  name: string
  website: string
  /** Where a person makes a key, opened in the browser. */
  keyPage: string
  keyPrefix: string
  /** Whether a person can connect it in Bloom, and whether it met the real provider yet. */
  offered: 'yes' | 'untried' | 'no'
  /** Loaded on first use: a provider's SDK must not cost start-up time. */
  connect: (key: string) => Promise<SandboxProvider>
}>

export const SANDBOX_PROVIDERS: readonly SandboxProviderEntry[] = [
  {
    id: 'boxd',
    name: 'boxd',
    website: 'https://boxd.sh',
    keyPage: CLOUD_KEYS.boxd.page,
    keyPrefix: 'bxd_',
    offered: 'untried',
    connect: async (key) =>
      (await import('./boxd/boxd-provider')).createBoxdProvider(
        key,
        standInUrl(process.env.BLOOM_BOXD_STAND_IN)
      )
  },
  {
    id: 'boat',
    name: 'boat',
    website: 'https://boat.dev',
    keyPage: 'https://boat.dev/dashboard',
    keyPrefix: 'boat_',
    offered: 'no',
    connect: async (key) => (await import('./boat/boat-provider')).createBoatProvider(key)
  },
  {
    id: 'instabox',
    name: 'InstaBox',
    website: 'https://instabox.sh',
    keyPage: CLOUD_KEYS.instabox.page,
    keyPrefix: 'ibk_',
    offered: 'yes',
    connect: async (key) =>
      (await import('./instabox/instabox-provider')).createInstaboxProvider(key, {
        baseUrl: standInUrl(process.env.BLOOM_INSTABOX_STAND_IN)
      })
  }
]

export function getSandboxProviderEntry(id: SandboxProviderId): SandboxProviderEntry {
  const entry = SANDBOX_PROVIDERS.find((candidate) => candidate.id === id)
  if (!entry) {
    throw new Error(`Unknown sandbox provider: ${id}`)
  }
  return entry
}
