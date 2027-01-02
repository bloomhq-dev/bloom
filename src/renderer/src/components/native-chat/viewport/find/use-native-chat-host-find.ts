import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import type {
  NativeChatFindEntry,
  NativeChatFindHit,
  NativeChatFindInput,
  NativeChatFindResult
} from '#shared/native-chat/find/native-chat-session-find'
import { isTextSearchQueryTooLarge } from '#shared/text-search/text-match-ranges'
import {
  getWindowParkVisible,
  subscribeWindowParkVisibility
} from '@/lib/window-activity/window-park-visibility'
import {
  NATIVE_CHAT_BOT_FIND_UNFOLDED_ATTRIBUTE,
  NATIVE_CHAT_FIND_FOLD_ATTRIBUTE
} from './native-chat-find-query'
import { useLiveJournalItems } from '../../session/structured/read/streamed-reply-hold'
import {
  askForMatch,
  askHost,
  searchReason,
  type Searched,
  useLastMatchPlace,
  useSearchRequest,
  type SearchRequest
} from './use-native-chat-host-search'
import type { NativeChatFind } from './use-native-chat-find'
import {
  useNativeChatFindMatches,
  type NativeChatFindMatches
} from './use-native-chat-find-matches'
import {
  mergeNativeChatFindMatches,
  nativeChatFindDrawnRange,
  nativeChatFindEntryOf,
  nativeChatFindHostIndexAt,
  nativeChatFindPlaceOf,
  nativeChatFindSettledKey,
  type NativeChatHostFind
} from './native-chat-host-find'

/** Typing settles before the host is asked; a settled message or a scroll waits a little longer. */
const QUERY_DELAY_MS = 100
const REFRESH_DELAY_MS = 300
const TRANSCRIPT_COLUMN_SELECTOR = '[data-native-chat-transcript-column]'

/** Only a host without the method falls back for good; any other failure tries again later. */
const isUnsupported = (error: unknown): boolean => isMethodMissing(error, HOSTS_BEFORE.v1_4_288)

type Landing = NativeChatFindHit & {
  query: string
  step: 'start' | 'extending' | 'opening' | 'revealing' | 'unfolding'
  open?: AbortController
  countFailed?: boolean
}

function startLanding(
  landingRef: RefObject<Landing | null>,
  hit: NativeChatFindHit,
  query: string,
  host: NativeChatHostFind | null,
  settle: () => void
): void {
  const landing: Landing = { ...hit, query, step: 'start' }
  landingRef.current = landing
  if (
    !host ||
    hit.itemId !== host.windowEnd ||
    host.windowEndIsFixed ||
    hit.contextBefore === undefined
  ) {
    settle()
    return
  }
  // A match already at the bottom of an older page still needs its reply.
  landing.step = 'extending'
  landing.open = new AbortController()
  void host.openAt(hit, landing.open.signal).then((opened) => {
    if (landingRef.current === landing) {
      landing.step = 'opening'
      // A new page brings new ranges. A failed read can still select the existing match.
      if (!opened) {
        settle()
      }
    }
  })
}

/** The host's hit for a drawn match that ends an older page, whose replies are not drawn yet. */
function hitAtPageEnd(
  match: Range,
  pageEnd: string | undefined,
  result: NativeChatFindResult | null,
  index: number
): NativeChatFindHit | null {
  if (!pageEnd || nativeChatFindEntryOf(match) !== pageEnd) {
    return null
  }
  const entry = result?.covered.find((row) => row.itemId === pageEnd)
  return entry?.contextBefore === undefined
    ? null
    : { ...entry, index, occurrence: index - entry.startIndex }
}

type DrawnRange = NonNullable<NativeChatFindInput['range']>
type SearchAnswer = {
  request: SearchRequest
  result: (NativeChatFindResult & { range: DrawnRange | undefined }) | null
  landed?: NativeChatFindEntry
  /** With nothing of the viewer's own found: how many matches the whole chat has. */
  elsewhere?: number
}

function inRange(sequence: number, range: DrawnRange | undefined): boolean {
  return !!range && range.from <= sequence && sequence <= range.to
}

// The host gave this row's index before the new window's count. Include its still-folded hits.
function withLandedRow(
  answer: SearchAnswer | null,
  request: SearchRequest,
  hit: NativeChatFindHit,
  count: number
): SearchAnswer | null {
  if (
    answer?.request !== request ||
    !answer.result ||
    hit.index < 0 ||
    inRange(hit.sequence, answer.result.range)
  ) {
    return answer
  }
  const { itemId, sequence } = hit
  return { ...answer, landed: { itemId, sequence, startIndex: hit.index - hit.occurrence, count } }
}

function shownCount(
  drawn: NativeChatFindMatches,
  merge: ReturnType<typeof mergeNativeChatFindMatches> | null,
  hostCount: number,
  activePlace: number,
  elsewhere: number | undefined
): { matchCount: number; activeIndex: number; elsewhere: number } {
  if (!merge) {
    const { matchCount, activeIndex, otherCount } = drawn
    return { matchCount, activeIndex, elsewhere: matchCount === 0 ? otherCount : 0 }
  }
  // Drawn-only hits keep the preceding message number, unless they're the only matches.
  return {
    matchCount: hostCount || merge.total,
    activeIndex: hostCount ? nativeChatFindHostIndexAt(merge, activePlace + 1) - 1 : activePlace,
    elsewhere: merge.total === 0 ? elsewhere || drawn.otherCount : 0
  }
}

/** Whole-chat Find: the host counts settled stored messages, the drawn transcript adds live, tool
 *  and reasoning text, and a hit outside the drawn rows is brought in before it is selected. */
export function useNativeChatHostFind({
  host,
  revealRow,
  ...drawnArgs
}: Parameters<typeof useNativeChatFindMatches>[0] & {
  host: NativeChatHostFind | null
} & Pick<NativeChatFind, 'revealRow'>): Pick<
  NativeChatFindMatches,
  'matchCount' | 'activeIndex' | 'step'
> & {
  incomplete: boolean
  searching: boolean
  /** With `mine` and no match of it: how many the whole chat has. */
  elsewhere: number
} {
  const { query, mine: onlyMine = false, isVisible, rootRef, restoredQuery } = drawnArgs
  // A hidden window asks the host nothing, as a hidden pane doesn't.
  const windowShown = useSyncExternalStore(subscribeWindowParkVisibility, getWindowParkVisible)
  const setHostAvailable = host?.setHostAvailable
  const { request, answers } = useSearchRequest(host, query, onlyMine)
  const { search, mine } = request
  const [unsupportedSearch, setUnsupportedSearch] = useState<{ search: SearchRequest['search'] }>()
  const active =
    !!search &&
    unsupportedSearch?.search !== search &&
    isVisible &&
    windowShown &&
    query.length > 0 &&
    !isTextSearchQueryTooLarge(query)
  const [answer, setAnswer] = useState<SearchAnswer | null>(null)
  const [hostActive, setHostActive] = useState<{ request: SearchRequest; index: number } | null>(
    null
  )
  const [range, setRange] = useState<DrawnRange | undefined>()
  const [drawnMatches, setDrawnMatches] = useState<readonly Range[]>([])
  const landingRef = useRef<Landing | null>(null)
  const stepRef = useRef<AbortController | null>(null)
  // A bar restored with its chat has searched already: it keeps the reader's place.
  const searchedRef = useRef<Searched>({ query: restoredQuery ?? null, onlyMine })
  const items = host?.items
  const itemOf = useMemo(() => new Map((items ?? []).map((item) => [item.itemId, item])), [items])
  const liveItems = useLiveJournalItems(host?.liveRead) ?? host?.liveItems
  const windowEnd = host?.windowEnd
  const extendableEnd = host?.windowEndIsFixed ? undefined : windowEnd
  const settled = useMemo(
    () => (liveItems ? nativeChatFindSettledKey(liveItems, answers) : ''),
    [liveItems, answers]
  )

  const dropLanding = (): void => {
    landingRef.current?.open?.abort()
    landingRef.current = null
  }

  // A hit is selected once its row draws: loaded rows scroll in, others replace the window first.
  const settleLanding = (matches: readonly Range[], allMatches: readonly Range[]): void => {
    const landing = landingRef.current
    // An occurrence only indexes ranges drawn with the host’s matching rule.
    if (!landing || !host || host.localFallback || landing.query !== query) {
      return
    }
    if (landing.step === 'extending') {
      return
    }
    const row = allMatches.filter((part) => nativeChatFindEntryOf(part) === landing.itemId)
    const match = row[landing.occurrence]
    const index = match ? matches.indexOf(match) : -1
    if (index !== -1) {
      dropLanding()
      setHostActive(null)
      setAnswer((latest) => withLandedRow(latest, request, landing, row.length))
      drawn.select(index)
      return
    }
    if (match) {
      const fold = match.startContainer.parentElement?.closest(
        `[${NATIVE_CHAT_FIND_FOLD_ATTRIBUTE}]`
      )
      if (fold && landing.step !== 'unfolding') {
        landing.step = 'unfolding'
        fold.dispatchEvent(new Event('beforematch'))
      }
      return
    }
    if (landing.step === 'revealing' || landing.step === 'unfolding') {
      return
    }
    const failLanding = (): void => {
      dropLanding()
      if (landing.countFailed) {
        setHostAvailable?.(false, landing.query)
      }
    }
    if (itemOf.has(landing.itemId)) {
      if (rootRef.current?.querySelector(`[${NATIVE_CHAT_BOT_FIND_UNFOLDED_ATTRIBUTE}="false"]`)) {
        return
      }
      landing.step = 'revealing'
      revealRow(landing.itemId, () => {
        if (landingRef.current === landing) {
          // Keep the host position so Next can move past an unavailable row.
          failLanding()
        }
      })
    } else if (host.liveItems.some((item) => item.itemId === landing.itemId)) {
      host.returnToLive()
    } else if (landing.step === 'start') {
      landing.step = 'opening'
      const controller = new AbortController()
      landing.open = controller
      void host.openAt(landing, controller.signal).then((opened) => {
        if (!opened && landingRef.current === landing) {
          failLanding()
          setHostActive(null)
        }
      })
    }
  }
  const drawnMatchesRef = useRef<readonly Range[]>([])
  const allMatchesRef = useRef<readonly Range[]>([])
  const onSearched = (matches: readonly Range[], allMatches: readonly Range[]): void => {
    if (!host) {
      return
    }
    const column = rootRef.current?.querySelector(TRANSCRIPT_COLUMN_SELECTOR)
    const next = column ? nativeChatFindDrawnRange(column, itemOf) : undefined
    setRange((current) =>
      current?.from === next?.from && current?.to === next?.to ? current : next
    )
    drawnMatchesRef.current = matches
    allMatchesRef.current = allMatches
    setDrawnMatches(matches)
    settleLanding(matches, allMatches)
  }
  const drawn = useNativeChatFindMatches({
    ...drawnArgs,
    foldSearchVariants: host?.foldSearchVariants,
    onSearched
  })
  const placeRef = useLastMatchPlace(drawnMatches[drawn.activeIndex], itemOf)
  // Async answers land through the latest render's view, and only for the query they answer.
  const landRef = useRef((_hit: NativeChatFindHit, _for: string) => {})
  useLayoutEffect(() => {
    // A hit in the live tail switches us back at 'start'. A reader's jump cancels pending Find work.
    if (!windowEnd && landingRef.current?.step !== 'start') {
      stepRef.current?.abort()
      dropLanding()
      setHostActive(null)
    }
  }, [windowEnd])
  useLayoutEffect(() => {
    landRef.current = (hit, forQuery) => {
      if (forQuery === query) {
        dropLanding()
        startLanding(landingRef, hit, query, host, () =>
          settleLanding(drawnMatchesRef.current, allMatchesRef.current)
        )
      }
    }
  })

  const fail = useCallback(
    (error: unknown, signal: AbortSignal) => {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return
      }
      if (isUnsupported(error)) {
        setHostAvailable?.(false)
        setUnsupportedSearch({ search })
      } else {
        setAnswer({ request, result: null })
      }
      setHostActive(null)
    },
    [request, search, setHostAvailable]
  )
  useEffect(() => {
    // A new query, or Find stopping, drops a step or landing still on its way.
    return () => {
      stepRef.current?.abort()
      dropLanding()
      setHostActive(null)
    }
  }, [active, request])
  useEffect(() => {
    if (!active || !search) {
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const reason = searchReason(searchedRef.current, { query, onlyMine })
    const nothingDrawn = (): boolean => drawnMatchesRef.current.length === 0
    const timer = setTimeout(
      () => {
        const place = reason === 'switched' ? placeRef.current : null
        void askHost(
          {
            search,
            input: { query, mine, range, anchor: place ?? range?.from },
            reason,
            nothingDrawn,
            onFirst: (match) => {
              setHostAvailable?.(true)
              landRef.current(match, query)
            },
            onCounted: (full) => {
              searchedRef.current = { query, onlyMine }
              setAnswer({ request, result: full.complete ? { ...full, range } : null })
              if (reason === 'switched' && full.match && nothingDrawn()) {
                setHostActive({ request, index: full.match.index })
                landRef.current(full.match, query)
              }
            },
            onElsewhere: (elsewhere) =>
              setAnswer((latest) =>
                latest?.request === request ? { ...latest, elsewhere } : latest
              )
          },
          signal
        ).catch((error: unknown) => fail(error, signal))
      },
      reason === 'refresh' ? REFRESH_DELAY_MS : QUERY_DELAY_MS
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    active,
    fail,
    mine,
    onlyMine,
    search,
    request,
    query,
    range,
    settled,
    placeRef,
    setHostAvailable
  ])

  const current = active && answer?.request === request ? answer : null
  useLayoutEffect(() => {
    if (!current) {
      return
    }
    const landing = landingRef.current
    if (!current.result) {
      stepRef.current?.abort()
      setHostActive(null)
    }
    if (landing) {
      // Keep the first hit's matching rule until its row opens or fails.
      landing.countFailed = !current.result
    }
    if (current.result || !landing) {
      setHostAvailable?.(!!current.result, current.result ? undefined : current.request.query)
    }
  }, [current, setHostAvailable])
  // An older host left out the stored messages that are not drawn.
  const incomplete =
    current?.result === null || (onlyMine && host?.findsOwnWords === false && query.length > 0)
  const searching = active && current === null
  const result = host?.localFallback ? null : current?.result
  const hit = current?.landed
  const landed = hit && inRange(hit.sequence, range) ? hit : undefined
  const merge = useMemo(
    () =>
      result
        ? mergeNativeChatFindMatches(drawnMatches, result, result.range, itemOf, landed, answers)
        : null,
    [drawnMatches, result, itemOf, landed, answers]
  )
  const hostCount = result?.totalMatches ?? 0
  const pendingPlace =
    merge && hostActive?.request === request && hostActive.index < hostCount
      ? nativeChatFindPlaceOf(merge, hostActive.index)
      : -1
  const drawnPlace =
    merge && drawn.activeIndex >= 0 ? (merge.positions[drawn.activeIndex] ?? -1) : -1
  const activePlace = pendingPlace >= 0 ? pendingPlace : drawnPlace

  const step = useCallback(
    (direction: 1 | -1) => {
      if (!merge || !search || !current) {
        drawn.step(direction)
        return
      }
      const { total, positions } = merge
      if (total === 0) {
        return
      }
      const next =
        activePlace < 0
          ? direction > 0
            ? 0
            : total - 1
          : (activePlace + direction + total) % total
      const index = positions.indexOf(next)
      stepRef.current?.abort()
      dropLanding()
      if (index !== -1) {
        const hit = hitAtPageEnd(
          drawnMatches[index],
          extendableEnd,
          current.result,
          nativeChatFindHostIndexAt(merge, next)
        )
        if (hit) {
          setHostActive({ request, index: hit.index })
          landRef.current(hit, query)
          return
        }
        setHostActive(null)
        drawn.select(index)
        return
      }
      const hostIndex = nativeChatFindHostIndexAt(merge, next)
      setHostActive({ request, index: hostIndex })
      const controller = new AbortController()
      stepRef.current = controller
      askForMatch(search, { query, mine, range, index: hostIndex }, controller.signal, (found) => {
        if (found && found !== 'incomplete') {
          landRef.current(found, query)
          return
        }
        if (found === 'incomplete') {
          // Only the answer that supplied this index can be invalidated by it.
          setAnswer((latest) => (latest === current ? { request, result: null } : latest))
        }
        setHostActive(null)
      })
    },
    [
      activePlace,
      current,
      drawn,
      drawnMatches,
      extendableEnd,
      merge,
      mine,
      query,
      range,
      request,
      search
    ]
  )

  return {
    ...shownCount(drawn, merge, hostCount, activePlace, current?.elsewhere),
    step: merge ? step : drawn.step,
    incomplete,
    searching
  }
}
