// Who runs the model, apart from the program that asks for it: one list for every screen and start.

export type InferenceProviderLogo = 'relace' | 'vercel' | 'routerplus' | 'opencode'

/** US dollars for a million tokens, as the provider publishes them. */
export type InferencePrice = { input: number; cacheRead: number; output: number }

export type ManagedModel = {
  /** As the provider spells it; it is sent exactly so. */
  id: string
  name: string
  context: number
  output: number
  images: boolean
  price: InferencePrice
}

/** Bloom holds the key and writes the setup of these; every other one is set up in OpenCode itself. */
export type ManagedProvider = {
  baseUrl: string
  /** Only the OpenCode process gets this; its config names the variable, never the key. */
  keyVariable: string
  keyPage: string
  /** In every request, so a gateway cannot answer from somewhere else. */
  body: Readonly<Record<string, unknown>>
  /** Nothing outside this list starts, whatever a menu, a command or a config file says. */
  models: readonly ManagedModel[]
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
export type RoutingRuntime = (typeof ROUTING_RUNTIMES)[number]

export const isRoutingRuntime = (agent: string | null | undefined): agent is RoutingRuntime =>
  agent === 'opencode' || agent === 'opencode2'

const MILLION = 1_048_576

const passModel = (
  id: string,
  name: string,
  [input, cacheRead, output]: readonly [number, number, number],
  more: { context?: number; output?: number; images?: boolean } = {}
): ManagedModel => ({
  id,
  name,
  context: more.context ?? MILLION,
  output: more.output ?? 262_144,
  images: more.images ?? true,
  price: { input, cacheRead, output }
})

export const RELACE: InferenceProvider & { managed: ManagedProvider } = {
  id: 'relace',
  name: 'Relace',
  logo: 'relace',
  managed: {
    baseUrl: 'https://models.relace.ai/v1',
    keyVariable: 'BLOOM_PROVIDER_KEY_RELACE',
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
    keyVariable: 'BLOOM_PROVIDER_KEY_VERCEL_TOKEN_PASS',
    keyPage:
      'https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys',
    // Without this the gateway goes on with ordinary credits once the pass is used up.
    body: { providerOptions: { gateway: { only: ['token-pass'] } } },
    models: [
      passModel('moonshotai/kimi-k3.1-pro', 'Kimi K3.1 Pro', [2, 0.2, 10], { context: 1_000_000 }),
      passModel('moonshotai/kimi-k3', 'Kimi K3', [3, 0.3, 15], {
        context: 1_000_000,
        output: 131_072
      }),
      passModel('zai/glm-5.4', 'GLM 5.4', [1.2, 0.22, 4]),
      passModel('zai/glm-5.3', 'GLM 5.3', [1.4, 0.26, 4.4], {
        context: 1_000_000,
        output: 131_072,
        images: false
      }),
      passModel('zai/glm-5.3-flash', 'GLM 5.3 Flash', [0.15, 0.03, 0.5], {
        context: 1_000_000,
        output: 131_000
      }),
      passModel(
        'deepseek/deepseek-v4.1-flash-1214',
        'DeepSeek V4.1 Flash 1214',
        [0.15, 0.003, 0.6]
      ),
      passModel(
        'deepseek/deepseek-v4.1-flash-1017',
        'DeepSeek V4.1 Flash 1017',
        [0.15, 0.003, 0.6]
      ),
      // Follows the newest build, so it names none.
      passModel('deepseek/deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', [0.15, 0.003, 0.6], {
        output: 32_768
      }),
      passModel('amazon/ergo-1.0', 'Ergo 1.0', [1, 0.03, 3], { output: 131_072, images: false })
    ],
    pricesOf: '2027-01-02'
  }
}

export type ManagedInferenceProvider = typeof RELACE
export const MANAGED_PROVIDERS: readonly ManagedInferenceProvider[] = [RELACE, VERCEL_TOKEN_PASS]

const own = (
  id: string,
  name: string,
  logo: InferenceProviderLogo | null = null
): InferenceProvider => ({ id, name, logo, managed: null })

export const INFERENCE_PROVIDERS: readonly InferenceProvider[] = [
  ...MANAGED_PROVIDERS,
  own('routerplus', 'RouterPlus', 'routerplus'),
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

export const isKnownProvider = (id: string): boolean => {
  const key = id.toLowerCase()
  return BY_ID.has(key) || key.startsWith('routerplus')
}

/** One the person set up themselves keeps the name they gave it. */
export function inferenceProvider(id: string): InferenceProvider {
  const key = id.toLowerCase()
  const known = BY_ID.get(key)
  if (known) {
    return known
  }
  return key.startsWith('routerplus')
    ? { id, name: 'RouterPlus', logo: 'routerplus', managed: null }
    : { id, name: id.charAt(0).toUpperCase() + id.slice(1), logo: null, managed: null }
}

// Exact, so `Relace/…` in a config file is not taken for the real one.
export const managedProvider = (id: string | null | undefined): ManagedInferenceProvider | null =>
  MANAGED_PROVIDERS.find((provider) => provider.id === id) ?? null
