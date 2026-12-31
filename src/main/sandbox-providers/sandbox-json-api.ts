import {
  EnvironmentProviderError,
  type EnvironmentProviderErrorCode
} from '../environment-providers/environment-provider-driver'

const REQUEST_TIMEOUT_MS = 60_000

export type SandboxJsonRequest = {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  path: string
  body?: unknown
  headers?: Record<string, string>
  timeoutMs?: number
  /** Answers 404 with null instead of an error. */
  missingIsNull?: boolean
}

export type SandboxJsonApi = <T>(request: SandboxJsonRequest) => Promise<T | null>

/** The two HTTP providers differ in address, sign-in header and error body, nothing else. */
export function createSandboxJsonApi(options: {
  baseUrl: string
  key: string
  readError: (body: unknown) => { code: string; message: string }
  fetchImpl?: typeof fetch
}): SandboxJsonApi {
  const send = options.fetchImpl ?? fetch
  return async <T>(request: SandboxJsonRequest): Promise<T | null> => {
    let response: Response
    try {
      response = await send(`${options.baseUrl}${request.path}`, {
        method: request.method,
        headers: {
          authorization: `Bearer ${options.key}`,
          ...(request.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...request.headers
        },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        signal: AbortSignal.timeout(request.timeoutMs ?? REQUEST_TIMEOUT_MS)
      })
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
      throw new EnvironmentProviderError(
        timedOut ? 'timeout' : 'unavailable',
        timedOut ? 'The provider did not answer in time.' : 'The provider could not be reached.'
      )
    }
    if (response.status === 404 && request.missingIsNull) {
      return null
    }
    const text = await response.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      throw new EnvironmentProviderError(
        'invalid_response',
        'The provider sent no readable answer.'
      )
    }
    if (!response.ok) {
      const { code, message } = options.readError(body)
      throw new EnvironmentProviderError(codeForStatus(response.status), message, code)
    }
    return body as T
  }
}

function codeForStatus(status: number): EnvironmentProviderErrorCode {
  if (status === 401) {
    return 'unauthorized'
  }
  // 402 and 403 are plan, card or scope limits at both: a person has to do something there.
  if (status === 402 || status === 403 || status === 429) {
    return 'limit_reached'
  }
  if (status === 404) {
    return 'not_found'
  }
  if (status === 409) {
    return 'conflict'
  }
  return status >= 500 ? 'unavailable' : 'invalid_request'
}

export function readNestedError(body: unknown): { code: string; message: string } {
  const error =
    typeof body === 'object' && body !== null && 'error' in body
      ? (body as { error: unknown }).error
      : null
  const read = (key: string, fallback: string): string => {
    const value = typeof error === 'object' && error !== null ? Reflect.get(error, key) : null
    return typeof value === 'string' && value ? value : fallback
  }
  return { code: read('code', 'unknown'), message: read('message', 'The provider refused this.') }
}

export async function pollUntil<T>(
  read: () => Promise<T | null>,
  options: { timeoutMs: number; intervalMs: number; what: string; signal?: AbortSignal }
): Promise<T> {
  const deadline = Date.now() + options.timeoutMs
  for (;;) {
    options.signal?.throwIfAborted()
    const value = await read()
    if (value !== null) {
      return value
    }
    if (Date.now() > deadline) {
      throw new EnvironmentProviderError('timeout', `${options.what} took too long.`)
    }
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs))
  }
}
