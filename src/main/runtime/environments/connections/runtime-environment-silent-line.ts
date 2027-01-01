import type { RemoteRuntimeSharedControlConnection } from '../../../../shared/remote-runtime/control/remote-runtime-shared-control-connection'
import { probeAllRemoteRuntimeSocketsNow } from '../../../../shared/remote-runtime/remote-runtime-socket-liveness'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { unrefTimer } from '../../../../shared/timers/unref-timer'

// After sleep or another network a connection can be gone without a word. Keepalive gives a busy host 25 s, and
// a request its own 15 s. Silence alone proves nothing, but a host that answers on a new connection while the
// old one brings not one byte does.

const SILENT_MS = 1_200
const CHECK_TIMEOUT_MS = 8_000
const SOCKET_PROBE_MS = 3_000

/** Reads that may run twice, so the new connection's answer serves the one who waits. */
const REPEATABLE_READS = new Set(['agentSession.history', 'session.tabs.list'])

type Line = Pick<
  RemoteRuntimeSharedControlConnection,
  'isReady' | 'socketGeneration' | 'bytesReceived' | 'replaceSilentSocket'
>
type Answer = RuntimeRpcResponse<unknown>
type Ask = (method: string, params: unknown, timeoutMs: number) => Promise<Answer>

const checking = new WeakMap<Line, Promise<unknown>>()

/** From now: true once the same socket brought no byte while `ask` was answered over a new one. */
function watchSilence(line: Line): (() => boolean) | null {
  const generation = line.socketGeneration.peek()
  const bytes = line.isReady() ? line.bytesReceived() : undefined
  return bytes === undefined
    ? null
    : () => line.socketGeneration.isCurrent(generation) && line.bytesReceived() === bytes
}

function checkLine(
  line: Line,
  silent: () => boolean,
  asked: () => Promise<Answer>
): Promise<Answer> {
  const generation = line.socketGeneration.peek()
  return asked().then((answer) => {
    if (silent()) {
      line.replaceSilentSocket(generation)
      // The chats' own sockets took the same way; a live one answers at once.
      probeAllRemoteRuntimeSocketsNow(SOCKET_PROBE_MS, SOCKET_PROBE_MS)
    }
    return answer
  })
}

function checkOnce(line: Line, silent: () => boolean, ask: Ask): void {
  if (!checking.has(line)) {
    const check = checkLine(line, silent, () =>
      ask('status.get', { probe: true }, CHECK_TIMEOUT_MS)
    )
      .catch(() => undefined)
      .finally(() => checking.delete(line))
    checking.set(line, check)
  }
}

/** The computer woke, or is on another network: does this line still carry anything? */
export function checkSilentLine(line: Line, ping: () => Promise<unknown>, ask: Ask): void {
  const silent = watchSilence(line)
  if (!silent) {
    return
  }
  void ping().catch(() => undefined)
  unrefTimer(
    setTimeout(() => {
      if (silent()) {
        checkOnce(line, silent, ask)
      }
    }, SILENT_MS)
  )
}

/** Passes on a request's answer, and sees to it that it does not wait for a line that is gone. */
export function overSilentLine<T extends Answer>(
  line: Line,
  request: { method: string; params: unknown; timeoutMs: number },
  sent: Promise<T>,
  ping: () => Promise<unknown>,
  ask: Ask
): Promise<T> {
  const silent = watchSilence(line)
  if (!silent) {
    return sent
  }
  return new Promise<T>((resolve, reject) => {
    let again: Promise<unknown> | null = null
    const timer = setTimeout(() => {
      if (!silent()) {
        return
      }
      // A slow answer is silent too, so the old line gets a question it can answer at once.
      void ping().catch(() => undefined)
      if (!REPEATABLE_READS.has(request.method)) {
        checkOnce(line, silent, ask)
        return
      }
      again = checkLine(line, silent, () =>
        ask(request.method, request.params, request.timeoutMs)
      ).then(
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the same method and params as `sent`.
        (answer) => resolve(answer as T),
        () => undefined
      )
    }, SILENT_MS)
    unrefTimer(timer)
    sent.then(
      (answer) => {
        clearTimeout(timer)
        resolve(answer)
      },
      (error: unknown) => {
        clearTimeout(timer)
        void (again ?? Promise.resolve()).then(() => reject(error))
      }
    )
  })
}
