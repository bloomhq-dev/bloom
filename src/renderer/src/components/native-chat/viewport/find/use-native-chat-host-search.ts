import { type RefObject, useEffect, useMemo, useRef } from 'react'
import type {
  NativeChatFindHit,
  NativeChatFindInput,
  NativeChatFindResult
} from '#shared/native-chat/find/native-chat-session-find'
import { nativeChatFindEntryOf, type NativeChatHostFind } from './native-chat-host-find'

export type SearchRequest = {
  search: NativeChatHostFind['search'] | undefined
  query: string
  mine: NativeChatFindInput['mine']
}

/** The stored chat as this search may ask it: the host's read, and the request its answers belong to. */
export function useSearchRequest(
  host: NativeChatHostFind | null,
  query: string,
  onlyMine: boolean
): { request: SearchRequest; answers: boolean } {
  const answers = host?.findsOwnWords === true
  // A host that cannot tell who wrote what is not asked; what is drawn still can.
  const search = onlyMine && !answers ? undefined : host?.search
  const accountId = host?.viewerAccountId
  const request = useMemo<SearchRequest>(
    () => ({
      search,
      query,
      mine: onlyMine ? { ...(accountId !== undefined && { accountId }) } : undefined
    }),
    [search, query, onlyMine, accountId]
  )
  return { request, answers }
}

/** The stored row at the last active match: a switch of `mine` looks for the nearest one from there. */
export function useLastMatchPlace(
  match: Range | undefined,
  itemOf: ReadonlyMap<string, { sequence?: number }>
): RefObject<number | null> {
  const placeRef = useRef<number | null>(null)
  const entry = match ? nativeChatFindEntryOf(match) : null
  const sequence = entry === null ? undefined : itemOf.get(entry)?.sequence
  const matched = match !== undefined
  useEffect(() => {
    if (matched) {
      placeRef.current = sequence ?? null
    }
  }, [sequence, matched])
  return placeRef
}

export type Searched = { query: string | null; onlyMine: boolean }
type SearchReason = 'query' | 'switched' | 'refresh'

export function searchReason(last: Searched, next: Searched): SearchReason {
  if (last.query !== next.query) {
    return 'query'
  }
  return last.onlyMine === next.onlyMine ? 'refresh' : 'switched'
}

type HostQuestion = {
  search: NonNullable<SearchRequest['search']>
  input: Pick<NativeChatFindInput, 'query' | 'mine' | 'range' | 'anchor'>
  reason: SearchReason
  nothingDrawn: () => boolean
  onFirst: (match: NativeChatFindHit) => void
  onCounted: (full: NativeChatFindResult) => void
  onElsewhere: (count: number) => void
}

export async function askHost(question: HostQuestion, signal: AbortSignal): Promise<void> {
  const { search, input, reason, nothingDrawn } = question
  const { query, mine, range } = input
  const ask = async (asked: NativeChatFindInput): Promise<NativeChatFindResult> => {
    const answer = await search(asked, signal)
    signal.throwIfAborted()
    return answer
  }
  // A far first hit lands before the whole chat is counted; one on screen needs no host.
  if (reason === 'query' && nothingDrawn()) {
    const first = await ask({ query, mine, anchor: range?.from, firstOnly: true })
    if (first.match && nothingDrawn()) {
      question.onFirst(first.match)
    }
  }
  const full = await ask(reason === 'switched' ? { ...input, nearest: true } : input)
  question.onCounted(full)
  if (mine && full.complete && full.totalMatches === 0) {
    question.onElsewhere((await ask({ query })).totalMatches)
  }
}

/** One match by its number. `null`: the host has none there, or the search was called off. */
export function askForMatch(
  search: NonNullable<SearchRequest['search']>,
  input: NativeChatFindInput,
  signal: AbortSignal,
  onAnswer: (found: NativeChatFindHit | 'incomplete' | null) => void
): void {
  void search(input, signal)
    .then(
      (answer) => (answer.complete ? (answer.match ?? null) : 'incomplete'),
      (error: unknown) =>
        error instanceof Error && error.name === 'AbortError' ? null : 'incomplete'
    )
    .then((found) => {
      if (!signal.aborted) {
        onAnswer(found)
      }
    })
}
