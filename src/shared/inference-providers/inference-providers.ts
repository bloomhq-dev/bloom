// Who runs the model, apart from the program that asks for it: one list for every screen and start.

type InferenceProviderLogo = 'relace' | 'vercel' | 'routerplus' | 'fireworks' | 'opencode'

/** US dollars for a million tokens, as the provider publishes them. */
export type InferencePrice = { input: number; cacheRead: number; output: number }

export type ManagedModel = {
  /** As the provider spells it; it is sent exactly so. */
  id: string
  name: string
  context: number
  output: number
  images: boolean
  /** Null where the provider names no single price; it then reports the cost of each answer. */
  price: InferencePrice | null
}

/** Bloom holds the key and writes the setup of these; every other one is set up in OpenCode itself. */
type ManagedProvider = {
  baseUrl: string
  keyPage: string
  /** Its plain id belongs to a setup in OpenCode that Bloom leaves alone: every account has its own. */
  ownSetup?: true
  /** In every request, so a gateway cannot answer from somewhere else. */
  body: Readonly<Record<string, unknown>>
  /** Nothing outside this list starts, whatever a menu, a command or a config file says. */
  models: readonly ManagedModel[]
  /** A faster id of the same model the relay may send only while the provider says it is free. */
  ultraFast?: {
    id: string
    /** Its price when it is not free, per million tokens. */
    price: InferencePrice
  }
  pricesOf: string
}

export type InferenceProvider = {
  /** OpenCode's provider id: the part before the first slash of a model. */
  id: string
  name: string
  logo: InferenceProviderLogo | null
  managed: ManagedProvider | null
}

/** The programs that leave the choice of provider to the person. */
export const ROUTING_RUNTIMES = ['opencode', 'opencode2'] as const
type RoutingRuntime = (typeof ROUTING_RUNTIMES)[number]

export const isRoutingRuntime = (agent: string | null | undefined): agent is RoutingRuntime =>
  agent === 'opencode' || agent === 'opencode2'

export const RELACE: InferenceProvider & { managed: ManagedProvider } = {
  id: 'relace',
  name: 'Relace',
  logo: 'relace',
  managed: {
    baseUrl: 'https://models.relace.ai/v1',
    keyPage: 'https://app.relace.ai/organization/keys',
    body: {},
    // The only one the owner allows here, though Relace serves more.
    models: [
      {
        id: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
        name: 'DeepSeek V4.1 Flash 1214',
        context: 1_000_000,
        // Relace names no output limit; this is OpenCode's own fallback.
        output: 32_000,
        images: true,
        price: { input: 0.1, cacheRead: 0.002, output: 0.4 }
      }
    ],
    pricesOf: '2026-12-22'
  }
}

export const VERCEL_TOKEN_PASS: InferenceProvider & { managed: ManagedProvider } = {
  // Not `vercel`: a choice made before this one stays the plain AI Gateway.
  id: 'vercel-token-pass',
  name: 'Vercel Token Pass',
  logo: 'vercel',
  managed: {
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    keyPage:
      'https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys',
    // Without this the gateway goes on with ordinary credits once the pass is used up.
    body: { providerOptions: { gateway: { only: ['token-pass'] } } },
    // The only one the owner allows here, though the pass covers more.
    models: [
      {
        id: 'deepseek/deepseek-v4.1-flash-1214',
        name: 'DeepSeek V4.1 Flash 1214',
        context: 1_048_576,
        output: 262_144,
        images: true,
        price: { input: 0.15, cacheRead: 0.003, output: 0.6 }
      }
    ],
    pricesOf: '2027-01-02'
  }
}

/** An account beside the RouterPlus the owner set up in OpenCode, which keeps its own id and key. */
export const ROUTERPLUS: InferenceProvider & { managed: ManagedProvider } = {
  id: 'routerplus',
  name: 'RouterPlus',
  logo: 'routerplus',
  managed: {
    baseUrl: 'https://api.routerplus.com/v1',
    keyPage: 'https://app.routerplus.com/console/keys',
    ownSetup: true,
    // It moves a request between hosts of this exact model, never to another one.
    body: {},
    models: [
      {
        id: 'deepseek/deepseek-v4.1-flash-1214',
        name: 'DeepSeek V4.1 Flash 1214',
        context: 1_040_000,
        output: 163_840,
        images: true,
        // Each host has its own price.
        price: null
      }
    ],
    pricesOf: '2027-01-02'
  }
}

export const FIREWORKS_NEXUS: InferenceProvider & { managed: ManagedProvider } = {
  // Not `fireworks-ai`: that is the ordinary platform, which a person may have set up in OpenCode.
  id: 'fireworks-nexus',
  name: 'Fireworks Nexus',
  logo: 'fireworks',
  managed: {
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    // A key made here belongs to the Nexus plan; one of the ordinary platform is paid by its credits.
    keyPage: 'https://nexus.fireworks.ai/settings/api-keys',
    body: {},
    models: [
      {
        // The US, flex and ultra-fast ones have ids of their own and are not this model.
        id: 'deepseek-v4p1-flash-1214',
        name: 'DeepSeek V4.1 Flash 1214',
        context: 1_048_576,
        // Fireworks names no output limit; its own example asks for this.
        output: 131_072,
        images: true,
        price: { input: 0.15, cacheRead: 0.003, output: 0.6 }
      }
    ],
    ultraFast: {
      id: 'deepseek-v4p1-flash-1214-ultrafast',
      price: { input: 0.375, cacheRead: 0.0075, output: 1.5 }
    },
    pricesOf: '2027-01-02'
  }
}

export type ManagedInferenceProvider = typeof RELACE
export const MANAGED_PROVIDERS: readonly ManagedInferenceProvider[] = [
  RELACE,
  VERCEL_TOKEN_PASS,
  ROUTERPLUS,
  FIREWORKS_NEXUS
]

const own = (
  id: string,
  name: string,
  logo: InferenceProviderLogo | null = null
): InferenceProvider => ({ id, name, logo, managed: null })

export const INFERENCE_PROVIDERS: readonly InferenceProvider[] = [
  ...MANAGED_PROVIDERS,
  own('opencode-go', 'OpenCode Go', 'opencode'),
  own('opencode', 'OpenCode Zen', 'opencode'),
  own('vercel', 'Vercel AI Gateway', 'vercel'),
  own('openrouter', 'OpenRouter'),
  own('anthropic', 'Anthropic'),
  own('openai', 'OpenAI'),
  own('google', 'Google'),
  own('google-vertex', 'Google Vertex'),
  own('amazon-bedrock', 'Amazon Bedrock'),
  own('github-copilot', 'GitHub Copilot'),
  own('xai', 'xAI'),
  own('zai', 'Z.AI'),
  own('deepseek', 'DeepSeek'),
  own('lmstudio', 'LM Studio')
]

const BY_ID = new Map(INFERENCE_PROVIDERS.map((provider) => [provider.id, provider]))

const MARK = '--'
const SUFFIX = /^[a-z0-9]{6}$/

/** `relace` is the account from before there were more; every later one is `relace--k7f3q2`. */
export const newAccountId = (providerId: string, random: string): string =>
  `${providerId}${MARK}${random}`

type AccountOf = { provider: ManagedInferenceProvider; accountId: string }

/** Exact, so a look-alike in a config file is not taken for an account of Bloom. */
export function managedAccount(id: string | null | undefined): AccountOf | null {
  const [providerId, suffix, ...more] = (id ?? '').split(MARK)
  const provider = MANAGED_PROVIDERS.find((each) => each.id === providerId)
  const isAccount =
    suffix === undefined
      ? provider?.managed.ownSetup !== true
      : more.length === 0 && SUFFIX.test(suffix)
  return provider && id && isAccount ? { provider, accountId: id } : null
}

/** What the owner called each account, as the computers said last. Not a secret. */
const accountNames = new Map<string, string>()

export function rememberAccountNames(accounts: readonly { accountId: string; name: string }[]) {
  for (const { accountId, name } of accounts) {
    accountNames.set(accountId, name)
  }
}

/** An account is named only where there is something to tell apart. */
export function accountTitle({ provider, accountId }: AccountOf): string {
  const name = accountNames.get(accountId)
  const others = [...accountNames.keys()].some(
    (id) => id !== accountId && managedAccount(id)?.provider === provider
  )
  return name && (provider.managed.ownSetup || others)
    ? `${provider.name} · ${name}`
    : provider.name
}

/** Where one line has to say all of it. */
export function accountFullTitle({ provider, accountId }: AccountOf): string {
  const name = accountNames.get(accountId)
  return name ? `${provider.name} · ${name}` : provider.name
}

const isOwnRouterPlus = (key: string): boolean => key.startsWith('routerplus')

export const isKnownProvider = (id: string): boolean => {
  const key = id.toLowerCase()
  return BY_ID.has(key) || isOwnRouterPlus(key) || managedAccount(key) !== null
}

/** One the person set up themselves keeps the name they gave it. */
export function inferenceProvider(id: string): InferenceProvider {
  const key = id.toLowerCase()
  const account = managedAccount(key)
  if (account) {
    return { ...account.provider, id: key, name: accountTitle(account) }
  }
  const known = BY_ID.get(key)
  if (known && !known.managed) {
    return known
  }
  return isOwnRouterPlus(key)
    ? { id, name: 'RouterPlus', logo: 'routerplus', managed: null }
    : { id, name: id.charAt(0).toUpperCase() + id.slice(1), logo: null, managed: null }
}

/** All that an OpenCode process gets: it opens one model of one account, while that process runs. */
export const PROVIDER_RELAY_TOKEN_VARIABLE = 'BLOOM_PROVIDER_RELAY_TOKEN'
