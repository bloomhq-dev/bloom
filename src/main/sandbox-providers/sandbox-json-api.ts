import {
  EnvironmentProviderError,
  type EnvironmentProviderErrorCode
} from '../environment-providers/environment-provider-driver'

const REQUEST_TIMEOUT_MS = 60_000

type ReadError = {
  code: string
  message: string
  retryable?: boolean
  retryAfterSeconds?: number
  operationId?: string
}

/** The provider answered and said no, so the request did nothing. Without an answer nobody knows. */
export class SandboxRefusal extends EnvironmentProviderError {
  readonly retryable: boolean
  readonly retryAfterSeconds: number | null
  /** What is still going on there, when that is why. */
  readonly operationId: string | null

  constructor(code: EnvironmentProviderErrorCode, read: ReadError) {
    super(code, read.message, read.code)
    this.retryable = read.retryable ?? false
    this.retryAfterSeconds = read.retryAfterSeconds ?? null
    this.operationId = read.operationId ?? null
  }
}

export type SandboxJsonRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  path: string
  body?: unknown
  headers?: Record<string, string>
  timeoutMs?: number
  /** Answers 404 with null instead of an error. */
  missingIsNull?: boolean
  signal?: AbortSignal
}

export type SandboxJsonApi = <T>(request: SandboxJsonRequest) => Promise<T | null>

/** The two HTTP providers differ in address, sign-in header and error body, nothing else. */
export function createSandboxJsonApi(options: {
  baseUrl: string
  key: string
  readError: (body: unknown) => ReadError
  fetchImpl?: typeof fetch
}): SandboxJsonApi {
  const send = options.fetchImpl ?? fetch
  return async <T>(request: SandboxJsonRequest): Promise<T | null> => {
    let response: Response
    let text = ''
    const timeout = AbortSignal.timeout(request.timeoutMs ?? REQUEST_TIMEOUT_MS)
    try {
      response = await send(`${options.baseUrl}${request.path}`, {
        method: request.method,
        headers: {
          authorization: `Bearer ${options.key}`,
          ...(request.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...request.headers
        },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout
      })
      text = await response.text()
    } catch (error) {
      request.signal?.throwIfAborted()
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
      throw new EnvironmentProviderError(
        timedOut ? 'timeout' : 'unavailable',
        timedOut ? 'The provider did not answer in time.' : 'The provider could not be reached.'
      )
    }
    if (response.status === 404 && request.missingIsNull) {
      return null
    }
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
      const read = options.readError(body)
      const after = Number(response.headers.get('retry-after'))
      throw new SandboxRefusal(codeForStatus(response.status), {
        ...read,
        ...(response.status === 401
          ? {
              message:
                'This key is not accepted (any more). Make a new one there and connect again.'
            }
          : {}),
        retryAfterSeconds: read.retryAfterSeconds ?? (after > 0 ? after : undefined)
      })
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers name the answer that the provider documents.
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

export function readNestedError(body: unknown): ReadError {
  const nested = typeof body === 'object' && body !== null && 'error' in body ? body.error : null
  const error = typeof nested === 'object' && nested !== null ? nested : null
  const read = (key: string, fallback: string): string => {
    const value = error ? Reflect.get(error, key) : null
    return typeof value === 'string' && value ? value : fallback
  }
  const after = error ? Reflect.get(error, 'retryAfterSeconds') : null
  const operationId = read('operationId', '')
  return {
    code: read('code', 'unknown'),
    message: read('message', 'The provider refused this.'),
    retryable: error ? Reflect.get(error, 'retryable') === true : false,
    ...(typeof after === 'number' ? { retryAfterSeconds: after } : {}),
    ...(operationId ? { operationId } : {})
  }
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
