import { useCallback, useMemo, useOptimistic } from 'react'
import { usePublishedPendingBots } from '../needs-you/bot-needs-you-published'
import { useShallow } from '@/store/shallow'
import { botRefKey } from '@/lib/bot-hosts'
import type { BotSidebarSelectionEntry } from './ordering/use-bot-sidebar-selection'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBotFolders } from '../folders/bot-folder-storage'
import {
  canHidePoppedOut,
  isSecondaryAppWindow
} from '@/lib/workspace/ownership/window-ownership-client'
import { folderLayoutHere, withoutFoldersElsewhere } from '../folders/bot-folder-partial-view'
import type { BotAskPanes } from '../folders/bot-folder-attention'
import { arrangeFolders } from '../folders/bot-sidebar-folders'
import { askSet } from '@/lib/bot-catalog-attention'
import { arrangePins, canPin, useBotPins } from './ordering/bot-pins'
import { botSidebarEntryKey, poppedOutBotEntryKeys } from '../hosts/bot-sidebar-entry-keys'
import {
  botPreviewSignal,
  type BotPreviewSignal
} from '../../../../../shared/bots/sidebar/bot-collapsed-preview'
import { useWindowOwnershipIndex } from '@/lib/workspace/ownership/window-ownership-index'
import { getFolderWorkspaceHostIdentity } from '../../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  useBotHomeWorkers,
  useBotSidebarArrangement,
  type BotHomeWorkerInput
} from './ordering/use-bot-sidebar-arrangement'
import { useBotPreviewFacts } from './rows/BotCollapsedPreview'
import { useBehindMain, useMainBots } from './main-bots/use-main-bots'
import {
  besideMain,
  keepServersTogether,
  withBehindMain,
  withoutFollowers
} from '../../../../../shared/bots/sidebar/bot-sidebar-main-bots'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'

const emptyIds: ReadonlySet<string> = new Set()
export function useBotSidebarList(
  savedEntries: BotSidebarSelectionEntry[],
  botWorkspaceId: string | null,
  activeWorkspaceId: string | null,
  tabScoped: boolean,
  foldersEnabled: boolean,
  /** A row that has to be in the list, such as a renamed one. */
  wantedId?: string | null,
  foundId?: string
) {
  // Compute home & worker statuses once and share across sorting and folded preview.
  const ownershipIndex = useWindowOwnershipIndex()
  const poppedOutEntryKeys = useMemo(
    () => poppedOutBotEntryKeys(savedEntries, ownershipIndex),
    [savedEntries, ownershipIndex]
  )
  const savedHomeBots = useMemo<BotHomeWorkerInput[]>(
    () =>
      savedEntries.map((entry) => ({
        home: entry.home,
        bot: entry.kind === 'bot' ? entry.bot : null
      })),
    [savedEntries]
  )
  const homeWorkers = useBotHomeWorkers(savedHomeBots)
  const homeWorkersByHostIdentity = new Map(
    savedEntries.map(({ home }, i) => [getFolderWorkspaceHostIdentity(home), homeWorkers[i]!])
  )
  const savedRows = savedEntries.filter((e) => e.kind === 'bot')
  const savedFacts = useBotPreviewFacts(savedRows, homeWorkersByHostIdentity)
  const sortSignals = new Map<string, BotPreviewSignal>()
  const factById = new Map<string, (typeof savedFacts)[number]>()
  const sharedLayout = useBotFolders(foldersEnabled)
  const ownFolds = useAppStoreKey('collapsedGroups', (s) => (isSecondaryAppWindow() ? s : null))
  const layout = useMemo(
    () => (ownFolds ? folderLayoutHere(sharedLayout, savedEntries, ownFolds) : sharedLayout),
    [ownFolds, sharedLayout, savedEntries]
  )
  const hidesPoppedOut =
    useAppStoreKey('botSidebarView', (s) => s.hidePoppedOutBots) && canHidePoppedOut()
  const shownLayout = useMemo(
    () =>
      hidesPoppedOut ? withoutFoldersElsewhere(layout, savedEntries, poppedOutEntryKeys) : layout,
    [hidesPoppedOut, layout, savedEntries, poppedOutEntryKeys]
  )
  const sortBy = useAppStoreKey('botSidebarView', (s) => s.sortBy)
  const manual = sortBy === 'manual'
  const hideSleeping = useAppStoreKey('botSidebarView', (s) => s.hideSleepingBots) && !tabScoped
  const pending = usePublishedPendingBots(hideSleeping)
  const pins = useBotPins(foldersEnabled)
  const pinKeys = askSet(pins.keys)
  const permissions = new Map<string, readonly (string | null)[]>()
  const asleepIds = new Set<string>()
  const workerFailed = new Set<string>()
  const openIds: string[] = []
  for (const fact of savedFacts) {
    const key = botSidebarEntryKey(fact.bot)
    if (sortBy === 'smart') {
      sortSignals.set(key, fact.sortSignal)
    }
    factById.set(key, fact)
    const home = getFolderWorkspaceHostIdentity(fact.home)
    const asks = homeWorkersByHostIdentity.get(home)?.asks
    if (asks?.length) {
      permissions.set(botRefKey(fact.bot), asks)
    }
    const { workers, workerStatuses } = homeWorkersByHostIdentity.get(home) ?? {}
    if (workerStatuses?.includes('failed')) {
      workerFailed.add(key)
    }
    const away = botWorkspaceId !== folderWorkspaceKey(fact.home.id)
    const isOpen = !away || Boolean(workers?.some((w) => w.id === activeWorkspaceId))
    if (isOpen) {
      openIds.push(key)
    }
    if (!hideSleeping) {
      continue
    }
    // Keep the open bot, any pinned one and any popped-out bot visible.
    const sleeping =
      fact.sortSignal !== 'attention' &&
      botPreviewSignal(fact) === null &&
      !poppedOutEntryKeys.has(key) &&
      !pinKeys.has(key) &&
      (fact.bot.paused || !pending?.has(botRefKey(fact.bot)))
    if (sleeping && !isOpen) {
      asleepIds.add(key)
    }
  }
  const listed = useBotSidebarArrangement(
    savedEntries,
    homeWorkers,
    asleepIds,
    sortSignals,
    poppedOutEntryKeys,
    { ignoreFilters: tabScoped, pinned: pinKeys }
  )
  const outOfSight = useShallow((ids: ReadonlySet<string>) => ids)(
    new Set([
      ...(pins.folded ? pins.keys : []),
      ...shownLayout.folders.flatMap(({ id, folded, keys }) =>
        folded || (pins.folded && pinKeys.has(`folder:${id}`))
          ? keys.filter((key) => !pinKeys.has(key))
          : []
      )
    ])
  )
  const underMain = useBehindMain(
    savedEntries,
    listed,
    [...pins.keys, ...(wantedId ? [wantedId] : [])],
    openIds,
    foundId,
    poppedOutEntryKeys,
    outOfSight,
    !tabScoped
  )
  const { shown: sorted, behind, servers } = underMain
  const mainBots = useMainBots(
    underMain,
    savedEntries,
    factById,
    workerFailed,
    useShallow((asks: BotAskPanes) => asks)(permissions)
  )
  const findable = useMemo(() => withBehindMain(sorted, behind), [sorted, behind])
  const [preview, setPreview] = useOptimistic<{
    ids: readonly string[]
    sortBy: typeof sortBy
  } | null>(null)
  const showOrder = useCallback(
    (ids: readonly string[]) => setPreview({ ids, sortBy }),
    [setPreview, sortBy]
  )
  const loosePlace = useCallback(
    (id: string) => (pins.keys.includes(id) ? 'pinned' : undefined),
    [pins]
  )
  const arranged = useMemo(() => {
    const rank = new Map(
      preview?.sortBy === sortBy ? preview.ids.map((id, index) => [id, index]) : []
    )
    const ordered = rank.size
      ? sorted.toSorted((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
      : sorted
    return keepServersTogether(ordered, servers.values(), loosePlace)
  }, [preview, sorted, sortBy, servers, loosePlace])
  const grouped = useMemo(() => {
    if (!layout.folders.length && !layout.loose.length) {
      return null
    }
    const folders = arrangeFolders(arranged, shownLayout, manual)
    const placeOf = (id: string): string | undefined => loosePlace(id) ?? folders.byKey.get(id)?.id
    const together = <R extends { id: string }>(rows: readonly R[]): R[] => [
      ...keepServersTogether(rows, servers.values(), placeOf)
    ]
    return {
      ...folders,
      all: together(folders.all),
      visible: together(folders.visible),
      rows: together(folders.rows).map((row) =>
        row.kind === 'folder' ? { ...row, members: together(row.members) } : row
      ),
      // What a folder moves past: a server as a whole.
      rootIds: withoutFollowers(folders.rootIds, servers, [], placeOf)
    }
  }, [arranged, layout, shownLayout, manual, servers, loosePlace])
  /** Saves a drop by the places that count, since the separate rows of a server only follow its main one. */
  const savedPlaces = useMemo(() => {
    const placeOf = (id: string): string | undefined => loosePlace(id) ?? grouped?.byKey.get(id)?.id
    return {
      beside: <T extends { relativeTo?: string; after?: boolean }>(
        target: T,
        moving: readonly string[]
      ): T => besideMain(target, servers, moving, placeOf),
      order: (ids: readonly string[], moved: string) =>
        withoutFollowers(ids, servers, [moved], placeOf)
    }
  }, [servers, grouped, loosePlace])
  const all = grouped?.all ?? arranged
  const pinned = useMemo(
    () => (pins.keys.length ? arrangePins(grouped?.rows ?? arranged, all, pins) : null),
    [pins, grouped, arranged, all]
  )
  const entries = pinned?.visible ?? grouped?.visible ?? arranged
  const rows = pinned?.rows ?? grouped?.rows ?? entries
  // Folded, a main row that is a group has no face, so who waits behind it shows its own.
  const waitingBehind = [...behind.values()].flat().filter(({ id }) => {
    const fact = factById.get(id)
    return fact && !fact.hostDown && botPreviewSignal(fact) === 'attention'
  })
  const facts = [...all, ...waitingBehind].flatMap((entry) => factById.get(entry.id) ?? [])
  const savedIds = useMemo(
    () => (layout.folders.length ? new Set(savedEntries.map((e) => e.id)) : emptyIds),
    [savedEntries, layout.folders]
  )
  return {
    homeWorkers,
    arranged: all,
    /** Also the rows behind a main one, for the search. */
    findable,
    waitingBehind: useShallow((rows: readonly BotSidebarSelectionEntry[]) => rows)(waitingBehind),
    mainBots,
    showOrder,
    savedPlaces,
    layout: shownLayout,
    sharedLayout,
    entries,
    rows,
    grouped,
    pinned,
    shown: rows.length > 0 || pinned !== null,
    topCount: pinned?.topCount ?? 0,
    /** The folder a row is drawn in; a separate pin is drawn in none. */
    folderOf: (id: string) => (pinned?.own.has(id) ? undefined : grouped?.byKey.get(id)),
    canPin: foldersEnabled && canPin(),
    manual,
    facts,
    elsewhere: new Map(savedEntries.map(({ id }, i) => [id, homeWorkers[i]!.elsewhere])),
    permissions: mainBots.permissions,
    savedIds
  }
}
