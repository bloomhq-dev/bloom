// How InstaBox wants to be called: every change has its own key, a refusal says whether and when to
// try again, and a change on a machine answers before it is done.
import { randomUUID } from 'node:crypto'
import { EnvironmentProviderError } from '../../environment-providers/environment-provider-driver'
import {
  createSandboxJsonApi,
  readNestedError,
  SandboxRefusal,
  type SandboxJsonRequest
} from '../sandbox-json-api'

export type InstaboxOperation = {
  id: string
  machineId: string
  state: 'queued' | 'running' | 'succeeded' | 'failed'
  error: { code: string; message: string } | null
}

export type InstaboxCalls = {
  /** Reads, and changes that may run once only: asked again only after a clear "not now". */
  ask: <T>(request: SandboxJsonRequest) => Promise<T | null>
  /** A change with a key of its own, so that a lost answer can be asked for again. */
  change: <T>(request: SandboxJsonRequest & { key?: string }) => Promise<T | null>
  settle: (operation: InstaboxOperation, signal?: AbortSignal) => Promise<void>
}

/** A slow start takes minutes at worst; longer than this a person wants to hear about it. */
const PATIENCE_MS = 5 * 60_000
const FIRST_PAUSE_MS = 1_000
const LONGEST_PAUSE_MS = 20_000
const LOST_ANSWERS = 3

export function createInstaboxCalls(options: {
  key: string
  baseUrl: string
  fetchImpl?: typeof fetch
}): InstaboxCalls {
  const api = createSandboxJsonApi({ ...options, readError: readNestedError })

  const persist = async <T>(
    send: (refusals: number) => Promise<T>,
    settings: { signal?: AbortSignal; lostAnswers: number }
  ): Promise<T> => {
    const deadline = Date.now() + PATIENCE_MS
    let refusals = 0
    let lost = 0
    for (;;) {
      settings.signal?.throwIfAborted()
      try {
        return await send(refusals)
      } catch (error) {
        let pause = Math.min(LONGEST_PAUSE_MS, FIRST_PAUSE_MS * 2 ** (refusals + lost))
        if (error instanceof SandboxRefusal) {
          if (error.operationId && error.reason === 'operation_conflict') {
            await waitFor(error.operationId, settings.signal)
            pause = 0
          } else if (!error.retryable) {
            throw error
          } else {
            pause = error.retryAfterSeconds === null ? pause : error.retryAfterSeconds * 1000
          }
          refusals += 1
        } else if (
          error instanceof EnvironmentProviderError &&
          (error.code === 'unavailable' || error.code === 'timeout') &&
          lost < settings.lostAnswers
        ) {
          lost += 1
        } else {
          throw error
        }
        if (Date.now() + pause > deadline) {
          throw error
        }
        await sleep(pause, settings.signal)
      }
    }
  }

  const ask = <T>(request: SandboxJsonRequest): Promise<T | null> =>
    persist(() => api<T>(request), {
      signal: request.signal,
      lostAnswers: request.method === 'GET' ? LOST_ANSWERS : 0
    })

  const read = async (id: string, signal?: AbortSignal): Promise<InstaboxOperation> => {
    const operation = await ask<InstaboxOperation>({
      method: 'GET',
      path: `/operations/${id}?wait=25s`,
      signal
    })
    if (!operation) {
      throw new EnvironmentProviderError('invalid_response', 'InstaBox sent an empty answer.')
    }
    return operation
  }

  /** Until it is over, whatever came of it. */
  const waitFor = async (id: string, signal?: AbortSignal): Promise<InstaboxOperation> => {
    const deadline = Date.now() + PATIENCE_MS
    for (;;) {
      signal?.throwIfAborted()
      const operation = await read(id, signal)
      if (operation.state === 'succeeded' || operation.state === 'failed') {
        return operation
      }
      if (Date.now() > deadline) {
        throw new EnvironmentProviderError('timeout', 'InstaBox took too long.')
      }
      await sleep(100, signal)
    }
  }

  return {
    ask,
    change: ({ key = randomUUID(), ...request }) =>
      persist(
        // A refusal is remembered under its key, so the next try needs a new one. A lost answer
        // keeps the key: that is what stops a second machine.
        (refusals) =>
          api({
            ...request,
            headers: {
              ...request.headers,
              'idempotency-key': refusals === 0 ? key : `${key}-${refusals}`
            }
          }),
        { signal: request.signal, lostAnswers: LOST_ANSWERS }
      ),
    settle: async (operation, signal) => {
      const done = operation.state === 'succeeded' ? operation : await waitFor(operation.id, signal)
      if (done.state === 'failed') {
        throw new EnvironmentProviderError(
          'unavailable',
          done.error?.message ?? 'InstaBox could not finish this.',
          done.error?.code ?? null
        )
      }
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms)
    function done(): void {
      signal?.removeEventListener('abort', stop)
      resolve()
    }
    function stop(): void {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', stop, { once: true })
  })
}
