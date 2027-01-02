// The one request that goes out: what OpenCode may say, what Bloom says itself, and nothing else.
import { isPlainRecord } from '#shared/validation/plain-record'
import type {
  ManagedInferenceProvider,
  ManagedModel
} from '#shared/inference-providers/inference-providers'
import { getMainHttpClient } from '../../network/http-client'

export class ProviderRequestRefusal extends Error {
  override readonly name = 'ProviderRequestRefusal'
}

/** Any of these can name another model or provider, or a plugin that asks one. */
const ROUTING = new Set([
  'models',
  'provider',
  'providers',
  'provideroptions',
  'route',
  'router',
  'fallback',
  'fallbacks',
  'plugins',
  'preset',
  'extra_body'
])
const SAID_BY_OPENCODE = [
  'messages',
  'tools',
  'tool_choice',
  'parallel_tool_calls',
  'temperature',
  'top_p',
  'max_tokens',
  'max_completion_tokens',
  'stop',
  'seed',
  'stream',
  'reasoning_effort',
  'response_format',
  'frequency_penalty',
  'presence_penalty'
] as const

export function providerRequestBody(
  said: unknown,
  provider: ManagedInferenceProvider,
  model: ManagedModel
): Record<string, unknown> {
  if (!isPlainRecord(said) || !Array.isArray(said.messages)) {
    throw new ProviderRequestRefusal(`${provider.name}: this is not a question Bloom can pass on.`)
  }
  if (said.model !== model.id) {
    throw new ProviderRequestRefusal(
      `${provider.name} only runs ${model.name} in Bloom, so “${String(said.model).slice(0, 120)}” was not asked.`
    )
  }
  const routing = Object.keys(said).find((key) => ROUTING.has(key.toLowerCase()))
  if (routing) {
    throw new ProviderRequestRefusal(
      `${provider.name}: “${routing}” could bring in another provider, so this was not sent.`
    )
  }
  // The agent runs its own tools; one of another kind runs at the gateway, at someone else's price.
  const tools: unknown[] = Array.isArray(said.tools) ? said.tools : said.tools ? [said.tools] : []
  if (tools.some((tool) => !isPlainRecord(tool) || tool.type !== 'function')) {
    throw new ProviderRequestRefusal(
      `${provider.name}: a tool in this question would run somewhere else, so this was not sent.`
    )
  }
  const kept = SAID_BY_OPENCODE.flatMap((key) =>
    Object.hasOwn(said, key) && said[key] !== undefined ? [[key, said[key]] as const] : []
  )
  return {
    ...Object.fromEntries(kept),
    ...provider.managed.body,
    model: model.id,
    // Without it a streamed answer says nothing about what it used.
    ...(said.stream === true ? { stream_options: { include_usage: true } } : {})
  }
}

export type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>

export const askProvider = (
  provider: ManagedInferenceProvider,
  key: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  fetch: ProviderFetch = (url, init) => getMainHttpClient().fetch(url, init)
): Promise<Response> =>
  fetch(`${provider.managed.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: body.stream === true ? 'text/event-stream' : 'application/json'
    },
    body: JSON.stringify(body),
    // A redirect would carry the key to an address nobody chose.
    redirect: 'error',
    signal
  })
