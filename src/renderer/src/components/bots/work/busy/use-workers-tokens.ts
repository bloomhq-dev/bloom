// What busy workers used so far, asked of the computer each runs on while something shows it. That
// computer counts by itself and answers from memory; an older one does not know the question.
import { useEffect, useMemo, useState } from 'react'
import { botHostTarget } from '@/lib/bot-hosts'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { BusyWorker } from '#shared/bots/work/busy-workers'
import {
  parseRoutableExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { isMethodUnknown } from '#shared/older-versions/hosts-before'

type Asked = Pick<BusyWorker, 'paneKey' | 'hostId' | 'since' | 'isOwn'>
export type WorkersTokens = ReadonlyMap<string, number>

const REREAD_MS = 30_000
/** It may be updated meanwhile. */
const ASK_OLDER_AGAIN_MS = 10 * 60_000
const MAX_KEPT = 200
const MAX_ASKED = 100
const olderSince = new Map<ExecutionHostId, number>()
// The last answers, so a card that opens again has its figures at once.
let kept: WorkersTokens = new Map()

/** A pane goes on to its next job with its own figure. */
export const tokensKey = ({ paneKey, since }: Pick<Asked, 'paneKey' | 'since'>): string =>
  `${paneKey} ${since}`

function keep(answers: readonly (readonly [string, number | null])[]): void {
  const next = new Map(kept)
  for (const [key, tokens] of answers) {
    next.delete(key)
    if (tokens !== null) {
      next.set(key, tokens)
    }
  }
  kept = new Map([...next].slice(-MAX_KEPT))
}

async function askHost(hostId: ExecutionHostId, workers: readonly Asked[]): Promise<void> {
  const older = olderSince.get(hostId)
  if (older !== undefined && Date.now() - older < ASK_OLDER_AGAIN_MS) {
    return
  }
  const asked = workers
    .flatMap(({ paneKey, since, isOwn }) => (paneKey ? [{ paneKey, since, isOwn }] : []))
    .slice(0, MAX_ASKED)
  try {
    const { tokens } = await callRuntimeRpc(
      botHostTarget(hostId),
      'jobCosts.soFar',
      {
        // Of a chat the person talks in, its turn; of a job, all of it.
        workers: asked.map(({ paneKey, since, isOwn }) => ({
          paneKey,
          ...(isOwn || since === undefined ? {} : { since })
        }))
      },
      { background: true }
    )
    olderSince.delete(hostId)
    keep(asked.map((worker, at) => [tokensKey(worker), tokens[at] ?? null]))
  } catch (error) {
    if (isMethodUnknown(error)) {
      olderSince.set(hostId, Date.now())
    }
  }
}

/** By `tokensKey`; absent where nothing is known. */
export function useWorkersTokens(workers: readonly Asked[]): WorkersTokens {
  const [tokens, setTokens] = useState(kept)
  const asked = useMemo(
    () =>
      JSON.stringify(
        workers.map(({ paneKey, hostId, since, isOwn }) => ({ paneKey, hostId, since, isOwn }))
      ),
    [workers]
  )
  useEffect(() => {
    const byHost = Map.groupBy<ExecutionHostId, Asked>(
      JSON.parse(asked) as Asked[],
      ({ hostId }) => hostId
    )
    const hosts = [...byHost].filter(([hostId]) => parseRoutableExecutionHostId(hostId))
    if (hosts.length === 0) {
      return
    }
    let ended = false
    const ask = (): void => {
      for (const [hostId, of] of hosts) {
        void askHost(hostId, of).then(() => {
          if (!ended) {
            setTokens(kept)
          }
        })
      }
    }
    // Asks at once, and not while the window is hidden.
    const stop = installWindowVisibilityInterval({
      run: ask,
      intervalMs: REREAD_MS,
      slowWhileUnfocused: true
    })
    return () => {
      ended = true
      stop()
    }
  }, [asked])
  return tokens
}
