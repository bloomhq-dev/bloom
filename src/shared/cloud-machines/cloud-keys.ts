// Where a person makes the key of a provider and what it may do: the form, its button and the prompt for an
// agent all read it here, so they never say different things.
import type { CloudProviderId } from './cloud-machines'

type CloudKeyFacts = {
  page: string
  /** In the words of the provider's own page; null while nobody has seen that page with Bloom. */
  asks: { kind: string; rights: readonly string[]; things: readonly string[] } | null
}

export const CLOUD_KEYS: Record<CloudProviderId, CloudKeyFacts> = {
  instabox: {
    page: 'https://dashboard.instabox.sh/api-keys',
    asks: {
      kind: 'Restricted',
      rights: ['Read', 'Write', 'Delete'],
      things: ['Machines', 'Snapshots']
    }
  },
  boxd: { page: 'https://app.boxd.sh/keys', asks: null }
}

export const wordList = (words: readonly string[]): string =>
  words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

/** For an agent that can use a browser. It knows only the provider, so no key can get into it. */
export function cloudKeyPrompt(id: CloudProviderId): string | null {
  const { page, asks } = CLOUD_KEYS[id]
  if (id !== 'instabox' || !asks) {
    return null
  }
  const rights = wordList(asks.rights)
  const each = asks.things.map((thing) => `${rights} for ${thing}`).join(', and ')
  return `Make an API key for Bloom at InstaBox, in my browser.
1. Open ${page}. If it asks to sign in, stop and let me do that.
2. Press Create Key. Name it "Bloom".
3. Under Permissions choose ${asks.kind}. Turn on ${each}.
4. Check that all six are on and that Full access is off. Then stop: I press Create and copy the key myself.
Do not read, copy or repeat the key, and change nothing else on the page.`
}
